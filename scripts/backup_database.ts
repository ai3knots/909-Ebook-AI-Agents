/**
 * Read-only snapshot of every MongoDB collection (no mongodump binary required).
 *
 * Output: databasebackup/<label>_<timestamp>/
 *   <collection>.bson            concatenated BSON docs (mongorestore-compatible)
 *   <collection>.ejson.json      canonical Extended JSON array
 *   <collection>.metadata.json   index definitions
 *   _manifest.json               per-collection document counts + sizes
 *
 * Usage: npx tsx scripts/backup_database.ts [label]
 * Only issues find()/count/listIndexes — it never writes to the database.
 */
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';

function loadEnvFile(filePath: string) {
  if (!fs.existsSync(filePath)) return;
  for (const rawLine of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    const val = line.slice(eqIdx + 1).trim().replace(/^['"]|['"]$/g, '');
    if (!process.env[key]) process.env[key] = val;
  }
}

async function dumpCollection(db: mongoose.mongo.Db, name: string, outDir: string) {
  const { BSON } = mongoose.mongo;
  const docs = await db.collection(name).find({}).toArray();
  const bsonBuffers = docs.map((d) => BSON.serialize(d));
  fs.writeFileSync(path.join(outDir, `${name}.bson`), Buffer.concat(bsonBuffers));
  fs.writeFileSync(
    path.join(outDir, `${name}.ejson.json`),
    BSON.EJSON.stringify(docs as any, undefined, 2, { relaxed: false })
  );
  const indexes = await db.collection(name).indexes();
  fs.writeFileSync(path.join(outDir, `${name}.metadata.json`), JSON.stringify({ indexes }, null, 2));
  return {
    collection: name,
    documents: docs.length,
    bsonBytes: bsonBuffers.reduce((n, b) => n + b.length, 0),
    ejsonBytes: fs.statSync(path.join(outDir, `${name}.ejson.json`)).size,
    indexes: indexes.length,
  };
}

async function main() {
  loadEnvFile(path.join(process.cwd(), '.env.local'));
  loadEnvFile(path.join(process.cwd(), '.env'));
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set');

  const label = (process.argv[2] || 'backup').replace(/[^\w-]/g, '_');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outDir = path.join(process.cwd(), 'databasebackup', `${label}_${stamp}`);
  fs.mkdirSync(outDir, { recursive: true });

  await mongoose.connect(uri);
  const db = mongoose.connection.db!;
  const names = (await db.listCollections().toArray())
    .map((c) => c.name)
    .filter((n) => !n.startsWith('system.'))
    .sort();

  const collections = [];
  for (const name of names) {
    const info = await dumpCollection(db, name, outDir);
    console.log(`  ${name}: ${info.documents} docs`);
    collections.push(info);
  }

  fs.writeFileSync(
    path.join(outDir, '_manifest.json'),
    JSON.stringify({ createdAt: new Date().toISOString(), databaseName: db.databaseName, collections }, null, 2)
  );
  console.log(`\nSnapshot of database "${db.databaseName}" (${collections.length} collections) written to:\n${outDir}`);
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('Backup failed:', err?.message || err);
  process.exit(1);
});
