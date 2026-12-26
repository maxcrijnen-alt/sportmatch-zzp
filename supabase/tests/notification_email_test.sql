-- Uitsluitend wegwerpfixtures. Nooit tegen een externe database uitvoeren.
\set ON_ERROR_STOP on
begin;

create function pg_temp.mail_id(label text) returns uuid
language sql immutable as $$ select md5('notification-email:' || label)::uuid $$;
create function pg_temp.check_mail(ok boolean, message text) returns void
language plpgsql as $$ begin
  if ok is not true then raise exception 'FAIL: %', message; end if;
end $$;
create function pg_temp.mail_notify(label text, who text, ntype text, href text default '/meldingen') returns void
language sql as $$
  insert into public.notifications(id,user_id,notification_type,title,body,href)
  values (pg_temp.mail_id(label),pg_temp.mail_id(who),ntype,label,'body',href);
$$;
create function pg_temp.mail_status(label text) returns text
language sql as $$ select status from public.notification_emails where notification_id=pg_temp.mail_id(label) $$;

insert into auth.users (id,email,email_confirmed_at,raw_user_meta_data)
select pg_temp.mail_id(label), label || '@mail.test',
       case when label = 'unverified' then null else now() end,
       jsonb_build_object('role','instructor','full_name',label)
from (values ('anna'),('bram'),('unverified'),('demo')) u(label);
insert into public.demo_sessions(id) values (pg_temp.mail_id('session'));
update public.profiles set demo_session_id=pg_temp.mail_id('session') where id=pg_temp.mail_id('demo');

-- Rechten: verzendlijst en claimfunctie zijn alleen voor de server.
select pg_temp.check_mail(
  not has_table_privilege('authenticated','public.notification_emails','SELECT')
  and not has_table_privilege('anon','public.notification_emails','SELECT')
  and not has_table_privilege('anon','public.notification_preferences','SELECT')
  and not has_function_privilege('authenticated','public.claim_notification_emails(integer)','EXECUTE')
  and not has_function_privilege('anon','public.claim_notification_emails(integer)','EXECUTE')
  and has_function_privilege('service_role','public.claim_notification_emails(integer)','EXECUTE'),
  'mail queue exposed to clients');

-- Voorkeuren: alleen de eigen rij.
select set_config('request.jwt.claim.sub',pg_temp.mail_id('bram')::text,false);
set role authenticated;
insert into public.notification_preferences(user_id,email_enabled) values (pg_temp.mail_id('bram'),false);
do $$ begin
  insert into public.notification_preferences(user_id,email_enabled) values (pg_temp.mail_id('anna'),false);
  raise exception 'FAIL: foreign preference created';
exception when insufficient_privilege then null; end $$;
select set_config('request.jwt.claim.sub',pg_temp.mail_id('anna')::text,false);
select pg_temp.check_mail((select count(*)=0 from public.notification_preferences),'foreign preference readable');
update public.notification_preferences set email_enabled=true;
-- Anna wijzigt haar profieladres; mail mag daar nooit heen.
update public.profiles set email='victim@elsewhere.test' where id=pg_temp.mail_id('anna');
reset role;
select pg_temp.check_mail(
  has_column_privilege('authenticated','public.notifications','read_at','UPDATE')
  and not has_column_privilege('authenticated','public.notifications','title','UPDATE')
  and not has_column_privilege('authenticated','public.notifications','body','UPDATE')
  and not has_column_privilege('authenticated','public.notifications','href','UPDATE')
  and not has_column_privilege('authenticated','public.notifications','user_id','UPDATE')
  and not has_column_privilege('anon','public.notifications','read_at','UPDATE'),
  'notification content writable');
select pg_temp.check_mail((select not email_enabled from public.notification_preferences where user_id=pg_temp.mail_id('bram')),'foreign preference changed');

select pg_temp.mail_notify('direct','anna','invitation_received','/opdrachten/1');
select pg_temp.mail_notify('read','anna','job_confirmed');
select pg_temp.mail_notify('old','anna','job_cancelled');
select pg_temp.mail_notify('unknown','anna','something_else');
select pg_temp.mail_notify('opted-out','bram','invitation_received');
select pg_temp.mail_notify('demo','demo','invitation_received');
select pg_temp.mail_notify('unverified','unverified','invitation_received');
select pg_temp.mail_notify('chat-1','anna','chat_message','/berichten/1');
select pg_temp.mail_notify('chat-2','anna','chat_message','/berichten/1');
select pg_temp.mail_notify('chat-other','anna','chat_message','/berichten/2');
select pg_temp.check_mail(
  pg_temp.mail_status('unknown') is null and pg_temp.mail_status('opted-out') is null
  and pg_temp.mail_status('demo') is null and pg_temp.mail_status('chat-2') is null
  and pg_temp.mail_status('chat-1')='pending' and pg_temp.mail_status('chat-other')='pending',
  'wrong notifications queued');

-- Als gebruiker: gelezen markeren mag, de tekst van een wachtende mail wijzigen niet.
set role authenticated;
update public.notifications set read_at=now() where id=pg_temp.mail_id('read');
do $$ begin
  update public.notifications set title='herschreven' where id=pg_temp.mail_id('direct');
  raise exception 'FAIL: queued mail content rewritten';
exception when insufficient_privilege then null; end $$;
reset role;
update public.notification_emails set created_at=now()-interval '25 hours' where notification_id=pg_temp.mail_id('old');

set role service_role;
create temp table claimed as select * from public.claim_notification_emails(20);
create temp table claimed_again as select * from public.claim_notification_emails(20);
reset role;
select pg_temp.check_mail(
  (select array_agg(title order by title)=array['chat-1','chat-other','direct'] from claimed),'wrong mails claimed');
select pg_temp.check_mail((select bool_and(recipient='anna@mail.test' and attempts=1) from claimed),'recipient not taken from Auth');
select pg_temp.check_mail((select count(*)=0 from claimed_again),'mail claimed twice');
select pg_temp.check_mail(
  pg_temp.mail_status('read')='skipped' and pg_temp.mail_status('old')='expired'
  and pg_temp.mail_status('unverified')='skipped','stale mail kept pending');

-- Na het lezen geeft een nieuw bericht in hetzelfde gesprek weer een mail.
update public.notifications set read_at=now() where id in (pg_temp.mail_id('chat-1'),pg_temp.mail_id('chat-2'));
select pg_temp.mail_notify('chat-3','anna','chat_message','/berichten/1');
select pg_temp.check_mail(pg_temp.mail_status('chat-3')='pending','message after reading not queued');

-- Uitzetten geldt ook voor mail die al klaarstond.
insert into public.notification_preferences(user_id,email_enabled) values (pg_temp.mail_id('anna'),false);
update public.notification_emails set next_attempt_at=now() where notification_id=pg_temp.mail_id('direct');
select pg_temp.check_mail((select count(*)=0 from public.claim_notification_emails(20)),'opt-out ignored for queued mail');
select pg_temp.check_mail(pg_temp.mail_status('direct')='skipped','opt-out left mail pending');
rollback;
select 'NOTIFICATION EMAIL TESTS GESLAAGD' as resultaat;
