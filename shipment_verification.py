"""Internal, branch-scoped POS-to-admin shipment verification."""
import authorization as auth
from audit import write_audit

PRE_DISPATCH = {'created','received','at_origin','delayed'}
ADVANCED = {'dispatched','in_transit','at_destination','out_for_delivery','delivered'}
APPROVED = {'approved','legacy'}
class VerificationConflict(ValueError):
    pass

def is_pos(user):
    return str(user.get('username') or '').strip().lower().startswith('pos.')

def migration31(c):
    # Additive migration. A previously dispatched shipment is exempt, not
    # falsely attributed to a verifying admin. Existing pending POS shipments
    # require the same verification as newly created ones.
    for name, definition in (
        ('verification_state', "TEXT NOT NULL DEFAULT 'pending'"),
        ('verification_version', 'INTEGER NOT NULL DEFAULT 0'),
        ('verification_request', "TEXT NOT NULL DEFAULT ''"),
        ('verification_reply', "TEXT NOT NULL DEFAULT ''"),
        ('verification_requested_by', 'INTEGER REFERENCES users(id) ON DELETE SET NULL'),
        ('verification_replied_by', 'INTEGER REFERENCES users(id) ON DELETE SET NULL'),
        ('verification_approved_by', 'INTEGER REFERENCES users(id) ON DELETE SET NULL'),
        ('verification_updated_at', 'TEXT'),
    ):
        c.execute(f'ALTER TABLE pos_shipment_records ADD COLUMN {name} {definition}')
    # Preserve historical progress (including delayed shipments that have
    # actually progressed). No new record is automatically approved.
    from transitions import canonical
    rows=c.execute('SELECT pr.shipment_id,pr.dispatched_at,s.status FROM pos_shipment_records pr JOIN shipments s ON s.id=pr.shipment_id').fetchall()
    for r in rows:
        progressed=r['dispatched_at'] or canonical(r['status']) in ADVANCED
        if not progressed and canonical(r['status'])=='delayed':
            progressed=any(canonical(e['status']) in ADVANCED for e in c.execute('SELECT status FROM shipment_events WHERE shipment_id=?',(r['shipment_id'],)))
        if progressed:
            c.execute("UPDATE pos_shipment_records SET verification_state='legacy' WHERE shipment_id=?",(r['shipment_id'],))

def record(c, awb):
    from transitions import ALIASES
    progressed=[label for label,state in ALIASES.items() if state in ADVANCED]
    marks=','.join('?' for _ in progressed)
    return c.execute(f"""SELECT pr.*,s.status AS shipment_status,s.awb,
         EXISTS(SELECT 1 FROM shipment_events e WHERE e.shipment_id=s.id AND e.status IN ({marks})) AS historical_progress,
         u.display_name AS pos_operator,u.username AS pos_username
         FROM pos_shipment_records pr JOIN shipments s ON s.id=pr.shipment_id
         JOIN users u ON u.id=pr.pos_user_id WHERE s.awb=?""",(*progressed,str(awb).strip().upper())).fetchone()

def can_manage(ctx,row):
    return (ctx['role']=='system_admin' and ctx['global_scope']) or (
        ctx['role']=='branch_manager' and row['branch_id'] in ctx['branch_ids'])

def can_reply(ctx,user,row):
    return is_pos(user) and row['pos_user_id']==user['id'] and row['branch_id'] in ctx['branch_ids']

def is_open(row):
    from transitions import canonical
    return not row['dispatched_at'] and not row['historical_progress'] and canonical(row['shipment_status']) in PRE_DISPATCH and row['verification_state']!='legacy'

def payload(row):
    return {key:row[key] for key in ('awb','verification_state','verification_version','verification_request',
        'verification_reply','verification_updated_at','pos_operator','pos_username')} | {'open':is_open(row)}

def get(c,ctx,user,awb,operator=False):
    row=record(c,awb)
    if not row:
        return None
    allowed=can_reply(ctx,user,row) if operator else (not is_pos(user) and can_manage(ctx,row))
    if not allowed: raise auth.AccessDenied('Verification is limited to the assigned POS operator and origin branch management.')
    return row

def change(c,ctx,user,awb,data,request,operator=False):
    row=get(c,ctx,user,awb,operator)
    if not row: return None
    if not is_open(row): raise VerificationConflict('Verification is closed after dispatch.')
    if not isinstance(data,dict) or set(data)-{'action','message','version'}:
        raise ValueError('Invalid verification request.')
    version=data.get('version')
    if type(version) is not int or version!=row['verification_version']:
        raise VerificationConflict('Verification has changed. Refresh and try again.')
    action=data.get('action')
    message=data.get('message','')
    if not isinstance(message,str) or len(message)>1000:
        raise ValueError('Verification message must be at most 1000 characters.')
    message=message.strip()
    state=row['verification_state']
    if operator:
        if state!='requested' or action not in ('confirm','issue'):
            raise VerificationConflict('Wait for an active admin verification request.')
        if action=='issue' and not message:
            raise ValueError('Describe the issue before sending.')
        fields={'verification_state':'confirmed' if action=='confirm' else 'issue',
                'verification_reply':message,'verification_replied_by':user['id']}
    elif action=='request':
        if not message: raise ValueError('Enter a verification message for the POS operator.')
        fields={'verification_state':'requested','verification_request':message,'verification_reply':'',
                'verification_requested_by':user['id'],'verification_replied_by':None,'verification_approved_by':None}
    elif action=='approve':
        if state!='confirmed': raise VerificationConflict('POS confirmation is required before approval.')
        fields={'verification_state':'approved','verification_approved_by':user['id']}
    else:
        raise ValueError('Invalid verification action.')
    c.execute('UPDATE pos_shipment_records SET '+','.join(key+'=?' for key in fields)+
              ',verification_version=verification_version+1,verification_updated_at=CURRENT_TIMESTAMP WHERE id=?',
              (*fields.values(),row['id']))
    updated=record(c,awb)
    write_audit(c,ctx,'shipment.verification.'+action,'shipment',row['shipment_id'],
                before=payload(row),after=payload(updated),metadata={'awb':row['awb']},request=request)
    return payload(updated)

def invalidate_for_edit(c,ctx,user,awb,request):
    row=record(c,awb)
    if not row or not is_open(row): return
    c.execute("""UPDATE pos_shipment_records SET verification_state='pending',
        verification_request='',verification_reply='',verification_requested_by=NULL,
        verification_replied_by=NULL,verification_approved_by=NULL,
        verification_version=verification_version+1,verification_updated_at=CURRENT_TIMESTAMP WHERE id=?""",(row['id'],))
    write_audit(c,ctx,'shipment.verification.invalidated','shipment',row['shipment_id'],
                before=payload(row),after=payload(record(c,awb)),metadata={'awb':row['awb']},request=request)

def require_approved(c,shipment_id):
    # check_transition also services legacy standalone fixtures with no POS table.
    if not c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pos_shipment_records'").fetchone(): return
    row=c.execute('SELECT verification_state FROM pos_shipment_records WHERE shipment_id=?',(shipment_id,)).fetchone()
    if row and row['verification_state'] not in APPROVED:
        raise ValueError('Admin shipment verification is required before dispatch.')
