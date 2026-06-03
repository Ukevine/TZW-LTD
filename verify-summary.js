const { Pool } = require('pg');
const path = require('path');

// Load environment variables
require('dotenv').config({ path: './.env' });

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 5432,
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  database: process.env.DB_NAME || 'postgres',
});

const API_BASE = 'http://localhost:5000/api';

async function main() {
  console.log('Starting automated verification for the Inspection Summary Feature...');
  
  try {
    // 1. ADMIN LOGIN
    res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@tzw.com', password: 'password123' }),
    });
    data = await res.json();
    if (res.status !== 200) {
      throw new Error(`Admin login failed: ${JSON.stringify(data)}`);
    }
    console.log('✓ Logged in as Admin.');
    const adminToken = data.token;

    // Retrieve active inspection (e.g. ID = 3, which is Pending)
    const inspCheck = await pool.query(
      `SELECT i.id, ea.extinguisher_id 
       FROM inspections i 
       JOIN extinguisher_assignments ea ON i.assignment_id = ea.id 
       WHERE i.status = 'Pending' LIMIT 1`
    );
    if (inspCheck.rows.length === 0) {
      throw new Error('No pending inspection found in DB!');
    }
    const targetInspection = inspCheck.rows[0];
    const inspectionId = targetInspection.id;
    const extId = targetInspection.extinguisher_id;
    console.log(`✓ Found target pending inspection ID: ${inspectionId} for extinguisher ID: ${extId}`);

    // 2. INSPECTOR LOGIN
    res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'inspector@tzw.com', password: 'password123' }),
    });
    data = await res.json();
    if (res.status !== 200) {
      throw new Error(`Inspector login failed: ${JSON.stringify(data)}`);
    }
    console.log('✓ Logged in as John Inspector.');
    const inspectorToken = data.token;

    // 3. SUBMIT INSPECTION SUMMARY (NEEDS_MAINTENANCE status)
    const summaryPayload = {
      inspection_status: 'NEEDS_MAINTENANCE',
      issues_identified: 'Pressure gauge reading critical low',
      notes: 'Requires extinguisher cylinder recharge.'
    };
    
    res = await fetch(`${API_BASE}/extinguishers/inspections/${inspectionId}/complete`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${inspectorToken}`
      },
      body: JSON.stringify(summaryPayload),
    });
    data = await res.json();
    if (res.status !== 200) {
      throw new Error(`Complete inspection failed: ${JSON.stringify(data)}`);
    }
    console.log('✓ Inspection completed. Response message:', data.message);
    console.log('✓ Automatic Extinguisher status update target:', data.extinguisher_status);

    // 4. DB VERIFICATION
    // Check inspection status in DB
    const dbInsp = await pool.query('SELECT status, inspection_status, issues_identified, notes FROM inspections WHERE id = $1', [inspectionId]);
    const row = dbInsp.rows[0];
    console.log(`✓ DB Verification: status is "${row.status}" (expected: Completed)`);
    console.log(`✓ DB Verification: inspection_status is "${row.inspection_status}" (expected: NEEDS_MAINTENANCE)`);
    console.log(`✓ DB Verification: issues_identified is "${row.issues_identified}"`);
    console.log(`✓ DB Verification: notes is "${row.notes}"`);
    
    if (row.status !== 'Completed' || row.inspection_status !== 'NEEDS_MAINTENANCE') {
      throw new Error('DB update check failed for inspection!');
    }

    // Check extinguisher status in DB
    const dbExt = await pool.query('SELECT status FROM extinguishers WHERE id = $1', [extId]);
    console.log(`✓ DB Verification: Extinguisher status is now "${dbExt.rows[0].status}" (expected: Maintenance)`);
    if (dbExt.rows[0].status !== 'Maintenance') {
      throw new Error('Extinguisher status was not updated to Maintenance!');
    }

    console.log('\n======================================================');
    console.log('INSPECTION SUMMARY FEATURE VERIFIED SUCCESSFULLY! ✓✓✓');
    console.log('======================================================');
    
  } catch (error) {
    console.error('\n❌ VERIFICATION FAILED:', error.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

main();
