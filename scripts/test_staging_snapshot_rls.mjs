// Run against disposable PostgreSQL embedded by @electric-sql/pglite.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const ownerA = '00000000-0000-4000-8000-000000000011';
const ownerB = '00000000-0000-4000-8000-000000000012';
const project = '00000000-0000-4000-8000-000000000021';
const other = '00000000-0000-4000-8000-000000000022';
const revision = '00000000-0000-4000-8000-000000000031';
const updated = '00000000-0000-4000-8000-000000000032';
const table = 'public.staging_project_snapshots';
const rows = Object.fromEntries(Array.from({length:16}, (_, index)=>[
  'S'+String(index+1).padStart(2,'0'), {index, synthetic:true}
]));
const records = {'formulador-cultural-prototipo-v1':JSON.stringify(rows),fc_active:'S13',
  'vt-staging-evidence-v1':JSON.stringify([{id:'E-1',source_url:'https://example.invalid/test'}])};
try {
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated;`);
  await db.exec(await readFile(new URL('./fixtures/staging_project_snapshots.sql',import.meta.url),'utf8'));
  const identity = async id => {
    await db.exec('reset role; set role authenticated');
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
  };
  const insert = (id,title) => db.query(
    `insert into ${table}(id,title,revision,records) values($1,$2,$3,$4) returning id`,
    [id,title,revision,JSON.stringify(records)]);
  await identity(ownerA);
  await insert(project,'Tumaco sintético');
  await insert(other,'Segundo proyecto sintético');
  assert.equal((await db.query(`select id from ${table}`)).rows.length,2);
  assert.deepEqual((await db.query(`select records from ${table} where id=$1`,[project])).rows[0].records,records);
  const change = prior => db.query(`update ${table} set revision=$1 where id=$2 and revision=$3 returning revision`,
    [updated,project,prior]);
  assert.equal((await change(revision)).rows[0].revision,updated);
  assert.equal((await change(revision)).rows.length,0);
  await identity(ownerB);
  assert.equal((await db.query(`select id from ${table}`)).rows.length,0);
  assert.equal((await change(updated)).rows.length,0);
  await assert.rejects(db.query(`insert into ${table}(id,user_id,title,revision,records)
    values(gen_random_uuid(),$1,'Suplantación',$2,'{}')`,[ownerA,revision]),/row-level security/);
  await assert.rejects(insert(project,'Colisión de otro usuario'),/duplicate key/);
  await insert('00000000-0000-4000-8000-000000000023','Proyecto B');
  await identity(ownerA);
  assert.equal((await db.query(`select id from ${table}`)).rows.length,2);
  await assert.rejects(db.query(`delete from ${table}`),/permission denied/);
  await db.exec('reset role; set role anon');
  await assert.rejects(db.query(`select id from ${table}`),/permission denied/);
  console.log('PASS PostgreSQL efímero: dos propietarios, 16 secciones, evidencia, revisión y rechazo de acceso cruzado.');
} finally {
  await db.close();
}
