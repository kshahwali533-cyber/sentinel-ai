-- Make Research authorization state changes and audit events atomic.
-- These RPCs are callable only by the trusted server-side service role.
create or replace function public.create_research_case_with_event(
  p_actor_user_id uuid,
  p_case jsonb
) returns jsonb
language plpgsql security invoker set search_path = pg_catalog
as $function$
declare v_case public.research_cases;
begin
  if p_actor_user_id is null or jsonb_typeof(p_case) <> 'object' then
    raise exception 'INVALID_RESEARCH_CASE_REQUEST';
  end if;
  insert into public.research_cases (
    owner_user_id, title, description, authorization_reference,
    authorization_evidence, authorized_assets, allowed_methods,
    allowed_test_categories, excluded_methods, scope_starts_at, scope_expires_at,
    authorization_status
  ) values (
    p_actor_user_id, p_case->>'title', coalesce(p_case->>'description',''),
    p_case->>'authorization_reference',
    coalesce(p_case->'authorization_evidence','[]'::jsonb),
    coalesce(p_case->'authorized_assets','[]'::jsonb),
    array(select jsonb_array_elements_text(coalesce(p_case->'allowed_methods','[]'::jsonb))),
    array(select jsonb_array_elements_text(coalesce(p_case->'allowed_test_categories','[]'::jsonb))),
    array(select jsonb_array_elements_text(coalesce(p_case->'excluded_methods','[]'::jsonb))),
    (p_case->>'scope_starts_at')::timestamptz,
    (p_case->>'scope_expires_at')::timestamptz,
    'draft'
  ) returning * into v_case;
  insert into public.research_case_events(case_id,actor_user_id,event_type,details)
  values (v_case.id,p_actor_user_id,'case.created',
    jsonb_build_object('authorization_reference_present',true,
      'asset_count',jsonb_array_length(v_case.authorized_assets)));
  return jsonb_build_object('id',v_case.id,'title',v_case.title,
    'authorization_status',v_case.authorization_status,'created_at',v_case.created_at);
end;
$function$;

create or replace function public.revoke_research_case_with_event(
  p_case_id uuid, p_actor_user_id uuid
) returns jsonb
language plpgsql security invoker set search_path = pg_catalog
as $function$
declare v_case public.research_cases; v_count integer;
begin
  update public.research_cases set authorization_status='revoked',updated_at=now()
  where id=p_case_id and owner_user_id=p_actor_user_id
    and authorization_status in ('authorized','pending_review')
  returning * into v_case;
  if not found then return null; end if;
  update public.research_case_approvals
  set status='revoked',reviewer_notes='Parent case authorization revoked by its owner.'
  where case_id=p_case_id and status in ('pending','approved');
  get diagnostics v_count = row_count;
  insert into public.research_case_events(case_id,actor_user_id,event_type,details)
  values (p_case_id,p_actor_user_id,'case.authorization_revoked',
    jsonb_build_object('revoked_approval_count',v_count));
  return jsonb_build_object('case',jsonb_build_object('id',v_case.id,
    'authorization_status',v_case.authorization_status),'revoked_approvals',v_count);
end;
$function$;

create or replace function public.submit_research_case_for_review_with_event(
  p_case_id uuid, p_actor_user_id uuid
) returns jsonb
language plpgsql security invoker set search_path = pg_catalog
as $function$
declare v_case public.research_cases;
begin
  update public.research_cases set authorization_status='pending_review',updated_at=now()
  where id=p_case_id and owner_user_id=p_actor_user_id
    and authorization_status in ('draft','rejected')
  returning * into v_case;
  if not found then return null; end if;
  insert into public.research_case_events(case_id,actor_user_id,event_type)
  values (p_case_id,p_actor_user_id,'case.submitted_for_review');
  return jsonb_build_object('id',v_case.id,'authorization_status',v_case.authorization_status);
end;
$function$;

create or replace function public.review_research_case_with_event(
  p_case_id uuid, p_actor_user_id uuid, p_decision text
) returns jsonb
language plpgsql security invoker set search_path = pg_catalog
as $function$
declare v_case public.research_cases;
begin
  if p_decision not in ('authorized','rejected') then
    raise exception 'INVALID_RESEARCH_REVIEW_DECISION';
  end if;
  select * into v_case from public.research_cases where id=p_case_id for update;
  if not found then return null; end if;
  if v_case.owner_user_id=p_actor_user_id then
    raise exception 'RESEARCH_OWNER_CANNOT_REVIEW' using errcode='42501';
  end if;
  if not exists (
    select 1 from public.research_case_reviewers r
    where r.case_id=p_case_id and r.reviewer_user_id=p_actor_user_id and r.status='active'
  ) then raise exception 'RESEARCH_ACTIVE_REVIEWER_REQUIRED' using errcode='42501'; end if;
  if v_case.authorization_status <> 'pending_review' then return null; end if;
  if p_decision='authorized' and (
    v_case.authorization_reference is null
    or jsonb_array_length(v_case.authorization_evidence)=0
    or jsonb_array_length(v_case.authorized_assets)=0
    or cardinality(v_case.allowed_methods)=0
    or cardinality(v_case.allowed_test_categories)=0
    or v_case.scope_starts_at is null or v_case.scope_expires_at is null
    or v_case.scope_expires_at <= now()
  ) then raise exception 'RESEARCH_AUTHORIZATION_EVIDENCE_INCOMPLETE'; end if;
  update public.research_cases set authorization_status=p_decision,updated_at=now()
  where id=p_case_id returning * into v_case;
  insert into public.research_case_events(case_id,actor_user_id,event_type,details)
  values (p_case_id,p_actor_user_id,'case.reviewed',jsonb_build_object('decision',p_decision));
  return jsonb_build_object('id',v_case.id,'authorization_status',v_case.authorization_status);
end;
$function$;

revoke all on function public.create_research_case_with_event(uuid,jsonb) from public,anon,authenticated;
revoke all on function public.revoke_research_case_with_event(uuid,uuid) from public,anon,authenticated;
revoke all on function public.submit_research_case_for_review_with_event(uuid,uuid) from public,anon,authenticated;
revoke all on function public.review_research_case_with_event(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.create_research_case_with_event(uuid,jsonb) to service_role;
grant execute on function public.revoke_research_case_with_event(uuid,uuid) to service_role;
grant execute on function public.submit_research_case_for_review_with_event(uuid,uuid) to service_role;
grant execute on function public.review_research_case_with_event(uuid,uuid,text) to service_role;

create or replace function public.assign_research_reviewer_with_event(
  p_case_id uuid, p_actor_user_id uuid, p_reviewer_user_id uuid
) returns jsonb
language plpgsql security invoker set search_path = pg_catalog
as $function$
declare v_assignment public.research_case_reviewers;
begin
  if p_actor_user_id is null or p_reviewer_user_id is null
     or p_actor_user_id=p_reviewer_user_id then
    raise exception 'INVALID_RESEARCH_REVIEWER_ASSIGNMENT';
  end if;
  if not exists (select 1 from public.research_cases c
    where c.id=p_case_id and c.owner_user_id=p_actor_user_id for update) then
    return null;
  end if;
  insert into public.research_case_reviewers(
    case_id,reviewer_user_id,assigned_by,status
  ) values (p_case_id,p_reviewer_user_id,p_actor_user_id,'active')
  on conflict (case_id,reviewer_user_id) do update
    set assigned_by=excluded.assigned_by,status='active',assigned_at=now()
  returning * into v_assignment;
  insert into public.research_case_events(case_id,actor_user_id,event_type,details)
  values (p_case_id,p_actor_user_id,'reviewer.assigned',
    jsonb_build_object('reviewer_user_id',p_reviewer_user_id));
  return jsonb_build_object('case_id',v_assignment.case_id,
    'reviewer_user_id',v_assignment.reviewer_user_id,'status',v_assignment.status);
end;
$function$;

create or replace function public.revoke_research_reviewer_with_event(
  p_case_id uuid, p_actor_user_id uuid, p_reviewer_user_id uuid
) returns jsonb
language plpgsql security invoker set search_path = pg_catalog
as $function$
declare v_assignment public.research_case_reviewers; v_count integer;
begin
  if p_actor_user_id is null or p_reviewer_user_id is null then
    raise exception 'INVALID_RESEARCH_REVIEWER_REVOCATION';
  end if;
  if not exists (select 1 from public.research_cases c
    where c.id=p_case_id and c.owner_user_id=p_actor_user_id for update) then
    return null;
  end if;
  update public.research_case_reviewers set status='revoked'
  where case_id=p_case_id and reviewer_user_id=p_reviewer_user_id and status='active'
  returning * into v_assignment;
  if not found then return null; end if;
  update public.research_case_approvals
  set status='revoked',reviewer_notes='Reviewer assignment revoked by the case owner.'
  where case_id=p_case_id and reviewer_user_id=p_reviewer_user_id
    and status in ('pending','approved');
  get diagnostics v_count = row_count;
  insert into public.research_case_events(case_id,actor_user_id,event_type,details)
  values (p_case_id,p_actor_user_id,'reviewer.revoked',
    jsonb_build_object('reviewer_user_id',p_reviewer_user_id,
      'revoked_approval_count',v_count));
  return jsonb_build_object('case_id',v_assignment.case_id,
    'reviewer_user_id',v_assignment.reviewer_user_id,
    'status',v_assignment.status,'revoked_approvals',v_count);
end;
$function$;

revoke all on function public.assign_research_reviewer_with_event(uuid,uuid,uuid) from public,anon,authenticated;
revoke all on function public.revoke_research_reviewer_with_event(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.assign_research_reviewer_with_event(uuid,uuid,uuid) to service_role;
grant execute on function public.revoke_research_reviewer_with_event(uuid,uuid,uuid) to service_role;

create or replace function public.request_research_plan_approval_with_event(
  p_case_id uuid, p_actor_user_id uuid, p_plan_hash text,
  p_target_origin text, p_target_path text, p_method text, p_test_category text
) returns jsonb
language plpgsql security invoker set search_path = pg_catalog
as $function$
declare v_case public.research_cases; v_reviewer uuid; v_approval public.research_case_approvals;
begin
  if p_actor_user_id is null or p_case_id is null
    or p_plan_hash !~ '^[0-9a-f]{64}$'
    or p_target_origin !~ '^https://[^/?#]+$'
    or p_target_path not like '/%' or p_target_path like '//%'
    or p_method not in ('GET','HEAD','OPTIONS')
    or p_test_category is null or char_length(trim(p_test_category)) not between 1 and 80 then
    raise exception 'INVALID_RESEARCH_PLAN_APPROVAL_REQUEST';
  end if;
  select * into v_case from public.research_cases
  where id=p_case_id and owner_user_id=p_actor_user_id for update;
  if not found or v_case.authorization_status <> 'authorized'
     or v_case.scope_expires_at is null or v_case.scope_expires_at <= now() then
    raise exception 'RESEARCH_CASE_NOT_AUTHORIZED' using errcode='42501';
  end if;
  select reviewer_user_id into v_reviewer
  from public.research_case_reviewers
  where case_id=p_case_id and status='active'
    and reviewer_user_id <> p_actor_user_id
  order by assigned_at asc limit 1;
  if v_reviewer is null then
    raise exception 'RESEARCH_INDEPENDENT_REVIEWER_REQUIRED' using errcode='42501';
  end if;
  insert into public.research_case_approvals(
    case_id,plan_hash,target_origin,target_path,method,test_category,
    status,reviewer_user_id,reviewer_notes,approved_at,expires_at
  ) values (
    p_case_id,p_plan_hash,p_target_origin,p_target_path,p_method,p_test_category,
    'pending',v_reviewer,'',null,null
  ) on conflict (case_id,plan_hash) do update set
    target_origin=excluded.target_origin,target_path=excluded.target_path,
    method=excluded.method,test_category=excluded.test_category,
    status='pending',reviewer_user_id=excluded.reviewer_user_id,
    reviewer_notes='',approved_at=null,expires_at=null,created_at=now()
  returning * into v_approval;
  insert into public.research_case_events(case_id,actor_user_id,event_type,details)
  values (p_case_id,p_actor_user_id,'plan.submitted_for_approval',
    jsonb_build_object('plan_hash',p_plan_hash,'target_origin',p_target_origin,
      'target_path',p_target_path,'method',p_method,'test_category',p_test_category));
  return jsonb_build_object('id',v_approval.id,'case_id',v_approval.case_id,
    'plan_hash',v_approval.plan_hash,'status',v_approval.status,
    'reviewer_user_id',v_approval.reviewer_user_id,'created_at',v_approval.created_at);
end;
$function$;

create or replace function public.decide_research_plan_approval_with_event(
  p_approval_id uuid, p_actor_user_id uuid, p_decision text, p_notes text
) returns jsonb
language plpgsql security invoker set search_path = pg_catalog
as $function$
declare v_approval public.research_case_approvals; v_case public.research_cases; v_case_id uuid;
begin
  if p_decision not in ('approved','rejected') or p_notes is null or char_length(p_notes)>3000 then
    raise exception 'INVALID_RESEARCH_PLAN_DECISION';
  end if;
  select case_id into v_case_id from public.research_case_approvals
  where id=p_approval_id and reviewer_user_id=p_actor_user_id;
  if not found then return null; end if;
  select * into v_case from public.research_cases where id=v_case_id for update;
  if not found then return null; end if;
  select * into v_approval from public.research_case_approvals
  where id=p_approval_id and reviewer_user_id=p_actor_user_id for update;
  if not found or v_approval.status <> 'pending' then return null; end if;
  if v_case.authorization_status <> 'authorized'
     or v_case.scope_expires_at is null or v_case.scope_expires_at <= now()
     or not exists(select 1 from public.research_case_reviewers r
       where r.case_id=v_approval.case_id and r.reviewer_user_id=p_actor_user_id and r.status='active') then
    raise exception 'RESEARCH_REVIEWER_OR_CASE_AUTHORIZATION_INACTIVE' using errcode='42501';
  end if;
  update public.research_case_approvals set
    status=p_decision,reviewer_notes=p_notes,
    approved_at=case when p_decision='approved' then now() else null end,
    expires_at=case when p_decision='approved' then now()+interval '1 hour' else null end
  where id=p_approval_id returning * into v_approval;
  insert into public.research_case_events(case_id,actor_user_id,event_type,details)
  values (v_approval.case_id,p_actor_user_id,'plan.reviewed',
    jsonb_build_object('approval_id',p_approval_id,'decision',p_decision));
  return jsonb_build_object('id',v_approval.id,'case_id',v_approval.case_id,
    'status',v_approval.status,'approved_at',v_approval.approved_at,'expires_at',v_approval.expires_at);
end;
$function$;

create or replace function public.revoke_research_plan_approval_with_event(
  p_approval_id uuid, p_actor_user_id uuid, p_notes text
) returns jsonb
language plpgsql security invoker set search_path = pg_catalog
as $function$
declare v_approval public.research_case_approvals; v_case_id uuid;
begin
  if p_notes is null or char_length(p_notes)>3000 then
    raise exception 'INVALID_RESEARCH_PLAN_REVOCATION';
  end if;
  select case_id into v_case_id from public.research_case_approvals
  where id=p_approval_id and reviewer_user_id=p_actor_user_id;
  if not found then return null; end if;
  perform 1 from public.research_cases where id=v_case_id for update;
  if not found then return null; end if;
  select * into v_approval from public.research_case_approvals
  where id=p_approval_id and reviewer_user_id=p_actor_user_id for update;
  if not found or v_approval.status <> 'approved' then return null; end if;
  if not exists(select 1 from public.research_case_reviewers r
    where r.case_id=v_approval.case_id and r.reviewer_user_id=p_actor_user_id and r.status='active') then
    raise exception 'RESEARCH_REVIEWER_ASSIGNMENT_INACTIVE' using errcode='42501';
  end if;
  update public.research_case_approvals set status='revoked',reviewer_notes=p_notes
  where id=p_approval_id returning * into v_approval;
  insert into public.research_case_events(case_id,actor_user_id,event_type,details)
  values (v_approval.case_id,p_actor_user_id,'plan.revoked',
    jsonb_build_object('approval_id',p_approval_id));
  return jsonb_build_object('id',v_approval.id,'case_id',v_approval.case_id,'status',v_approval.status);
end;
$function$;

revoke all on function public.request_research_plan_approval_with_event(uuid,uuid,text,text,text,text,text) from public,anon,authenticated;
revoke all on function public.decide_research_plan_approval_with_event(uuid,uuid,text,text) from public,anon,authenticated;
revoke all on function public.revoke_research_plan_approval_with_event(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.request_research_plan_approval_with_event(uuid,uuid,text,text,text,text,text) to service_role;
grant execute on function public.decide_research_plan_approval_with_event(uuid,uuid,text,text) to service_role;
grant execute on function public.revoke_research_plan_approval_with_event(uuid,uuid,text) to service_role;
