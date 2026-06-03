const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
require('dotenv').config();

async function initDb() {
  const dbUser = process.env.DB_USER || 'postgres';
  const dbPassword = process.env.DB_PASSWORD || 'postgres';
  const dbHost = process.env.DB_HOST || 'localhost';
  const dbPort = process.env.DB_PORT || 5432;
  const dbName = process.env.DB_NAME || 'tzw_db';

  // 1. Connect to the default 'postgres' database to check/create the target database
  console.log(`Connecting to default 'postgres' database at ${dbHost}:${dbPort}...`);
  const adminClient = new Client({
    host: dbHost,
    port: dbPort,
    user: dbUser,
    password: dbPassword,
    database: 'postgres'
  });

  try {
    await adminClient.connect();
    
    // Check if target database exists
    const checkDbRes = await adminClient.query("SELECT 1 FROM pg_database WHERE datname = $1", [dbName]);
    if (checkDbRes.rows.length === 0) {
      console.log(`Database '${dbName}' does not exist. Creating it now...`);
      await adminClient.query(`CREATE DATABASE ${dbName}`);
      console.log(`Database '${dbName}' created successfully.`);
    } else {
      console.log(`Database '${dbName}' already exists.`);
    }
  } catch (error) {
    console.error('Failed during administrative database checks:', error.message);
    process.exit(1);
  } finally {
    await adminClient.end();
  }

  // 2. Connect to the actual target database to run schema and seeds
  console.log(`\nConnecting to target database '${dbName}'...`);
  const client = new Client({
    host: dbHost,
    port: dbPort,
    user: dbUser,
    password: dbPassword,
    database: dbName
  });

  try {
    await client.connect();
    console.log('Connected successfully. Reading database.sql...');
    
    const sqlPath = path.join(__dirname, 'database.sql');
    const sql = fs.readFileSync(sqlPath, 'utf8');
    
    console.log('Executing schema and seeding SQL statements...');
    await client.query(sql);
    
    console.log('Database initialized and seeded successfully!');
  } catch (error) {
    console.error('Failed to initialize database tables:', error.message);
  } finally {
    await client.end();
  }
}

initDb();
