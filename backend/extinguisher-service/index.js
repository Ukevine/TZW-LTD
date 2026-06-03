const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const path = require('path');
const db = require('./db');

require('dotenv').config({ path: path.join(__dirname, '../../.env') });

const app = express();
const PORT = process.env.PORT || 5002;
const JWT_SECRET = process.env.JWT_SECRET || 'tzw_secret_jwt_key_2026_safe';

app.use(cors());
app.use(express.json());

// Log middleware
app.use((req, res, next) => {
  console.log(`[EXTINGUISHER-SERVICE] ${req.method} ${req.url}`);
  next();
});

// Helper to notify Notification Service
async function sendEmailNotification(email, subject, text, html) {
  try {
    const notifyUrl = 'http://localhost:5004/api/notifications/send-email';
    await fetch(notifyUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, subject, text, html })
    });
  } catch (error) {
    console.error(`[EXTINGUISHER-SERVICE] Failed to send email notification: ${error.message}`);
  }
}

// Authentication Middlewares
const authenticateJWT = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (authHeader) {
    const token = authHeader.split(' ')[1];
    jwt.verify(token, JWT_SECRET, (err, decoded) => {
      if (err) {
        return res.status(403).json({ error: 'Invalid or expired token' });
      }
      req.user = decoded;
      next();
    });
  } else {
    res.status(401).json({ error: 'Authorization token is required' });
  }
};

const authorizeRoles = (allowedRoles) => {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden: Insufficient permissions' });
    }
    next();
  };
};

// --- FIRE EXTINGUISHER CRUD ENDPOINTS ---

// 1. Create Extinguisher (Admin only)
app.post('/api/extinguishers', authenticateJWT, authorizeRoles(['Admin']), async (req, res) => {
  const { serial_number, location, type, size, installation_date, expiry_date, status } = req.body;

  if (!serial_number || !location || !type || !size || !installation_date || !expiry_date || !status) {
    return res.status(400).json({ error: 'All fields are required' });
  }

  if (!['Water', 'CO2', 'Foam', 'Dry Chemical'].includes(type)) {
    return res.status(400).json({ error: 'Invalid type. Choose Water, CO2, Foam, or Dry Chemical' });
  }

  if (!['2.5 lb', '5 lb', '9 lb', '12 lb'].includes(size)) {
    return res.status(400).json({ error: 'Invalid size. Choose 2.5 lb, 5 lb, 9 lb, or 12 lb' });
  }

  if (!['Active', 'Maintenance', 'Expired', 'Inactive'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status. Choose Active, Maintenance, Expired, or Inactive' });
  }

  try {
    // Check duplicate serial
    const dupRes = await db.query('SELECT id FROM extinguishers WHERE serial_number = $1', [serial_number.toUpperCase().trim()]);
    if (dupRes.rows.length > 0) {
      return res.status(409).json({ error: 'An extinguisher with this serial number is already registered' });
    }

    const insertRes = await db.query(
      `INSERT INTO extinguishers (serial_number, location, type, size, installation_date, expiry_date, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [serial_number.toUpperCase().trim(), location, type, size, installation_date, expiry_date, status]
    );

    res.status(201).json({
      message: 'Fire extinguisher registered successfully',
      extinguisher: insertRes.rows[0]
    });
  } catch (error) {
    console.error('[EXTINGUISHER-SERVICE] Create error:', error.message);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// 2. List All Extinguishers (Paginated, Filters & Search) (All Authenticated Users)
app.get('/api/extinguishers', authenticateJWT, async (req, res) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 10;
  const offset = (page - 1) * limit;

  const { status, type, search } = req.query;

  try {
    let queryStr = 'SELECT * FROM extinguishers';
    let countStr = 'SELECT COUNT(*) FROM extinguishers';
    const params = [];
    const countParams = [];
    let paramIndex = 1;
    const filterClauses = [];

    if (status) {
      filterClauses.push(`status = $${paramIndex}`);
      params.push(status);
      countParams.push(status);
      paramIndex++;
    }

    if (type) {
      filterClauses.push(`type = $${paramIndex}`);
      params.push(type);
      countParams.push(type);
      paramIndex++;
    }

    if (search) {
      filterClauses.push(`(serial_number ILIKE $${paramIndex} OR location ILIKE $${paramIndex})`);
      params.push(`%${search}%`);
      countParams.push(`%${search}%`);
      paramIndex++;
    }

    if (filterClauses.length > 0) {
      const clause = ' WHERE ' + filterClauses.join(' AND ');
      queryStr += clause;
      countStr += clause;
    }

    // Add pagination params
    queryStr += ` ORDER BY serial_number ASC LIMIT $${paramIndex++} OFFSET $${paramIndex}`;
    params.push(limit, offset);

    // Get data
    const dataRes = await db.query(queryStr, params);
    // Get count
    const countRes = await db.query(countStr, countParams);
    
    const totalCount = parseInt(countRes.rows[0].count);
    const totalPages = Math.ceil(totalCount / limit);

    res.status(200).json({
      data: dataRes.rows,
      pagination: {
        total: totalCount,
        page,
        limit,
        totalPages
      }
    });
  } catch (error) {
    console.error('[EXTINGUISHER-SERVICE] List error:', error.message);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// 3. View Extinguisher Details by ID
app.get('/api/extinguishers/:id', authenticateJWT, async (req, res) => {
  const { id } = req.params;

  try {
    const extRes = await db.query('SELECT * FROM extinguishers WHERE id = $1', [id]);
    if (extRes.rows.length === 0) {
      return res.status(404).json({ error: 'Fire extinguisher not found' });
    }

    res.status(200).json(extRes.rows[0]);
  } catch (error) {
    console.error('[EXTINGUISHER-SERVICE] Get details error:', error.message);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// 4. Update Extinguisher (Admin only)
app.put('/api/extinguishers/:id', authenticateJWT, authorizeRoles(['Admin']), async (req, res) => {
  const { id } = req.params;
  const { serial_number, location, type, size, installation_date, expiry_date, status } = req.body;

  if (!serial_number || !location || !type || !size || !installation_date || !expiry_date || !status) {
    return res.status(400).json({ error: 'All fields are required' });
  }

  try {
    // Check if extinguisher exists
    const checkRes = await db.query('SELECT id FROM extinguishers WHERE id = $1', [id]);
    if (checkRes.rows.length === 0) {
      return res.status(404).json({ error: 'Fire extinguisher not found' });
    }

    // Check duplicate serial number (excluding current)
    const dupRes = await db.query('SELECT id FROM extinguishers WHERE serial_number = $1 AND id <> $2', [serial_number.toUpperCase().trim(), id]);
    if (dupRes.rows.length > 0) {
      return res.status(409).json({ error: 'Another extinguisher is already registered with this serial number' });
    }

    const updateRes = await db.query(
      `UPDATE extinguishers 
       SET serial_number = $1, location = $2, type = $3, size = $4, installation_date = $5, expiry_date = $6, status = $7, updated_at = CURRENT_TIMESTAMP
       WHERE id = $8 RETURNING *`,
      [serial_number.toUpperCase().trim(), location, type, size, installation_date, expiry_date, status, id]
    );

    res.status(200).json({
      message: 'Fire extinguisher updated successfully',
      extinguisher: updateRes.rows[0]
    });
  } catch (error) {
    console.error('[EXTINGUISHER-SERVICE] Update error:', error.message);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// 5. Delete Extinguisher (Admin only)
app.delete('/api/extinguishers/:id', authenticateJWT, authorizeRoles(['Admin']), async (req, res) => {
  const { id } = req.params;

  try {
    const checkRes = await db.query('SELECT id FROM extinguishers WHERE id = $1', [id]);
    if (checkRes.rows.length === 0) {
      return res.status(404).json({ error: 'Fire extinguisher not found' });
    }

    await db.query('DELETE FROM extinguishers WHERE id = $1', [id]);
    res.status(200).json({ message: 'Fire extinguisher deleted successfully' });
  } catch (error) {
    console.error('[EXTINGUISHER-SERVICE] Delete error:', error.message);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// --- INSPECTION SCHEDULING ENDPOINTS ---

// 1. Schedule Inspection (Users & Admin)
app.post('/api/extinguishers/:id/schedule', authenticateJWT, authorizeRoles(['Admin', 'User']), async (req, res) => {
  const { id } = req.params; // extinguisher id
  const { scheduled_date, scheduled_time, inspector_id } = req.body;

  if (!scheduled_date || !scheduled_time) {
    return res.status(400).json({ error: 'Scheduled Date and Time are required' });
  }

  try {
    // Verify extinguisher exists
    const extRes = await db.query('SELECT serial_number, location FROM extinguishers WHERE id = $1', [id]);
    if (extRes.rows.length === 0) {
      return res.status(404).json({ error: 'Fire extinguisher not found' });
    }
    const ext = extRes.rows[0];

    // If inspector_id is provided, verify they are actually an Inspector or Admin
    if (inspector_id) {
      const userRes = await db.query('SELECT role, email, first_name FROM users WHERE id = $1', [inspector_id]);
      if (userRes.rows.length === 0 || !['Inspector', 'Admin'].includes(userRes.rows[0].role)) {
        return res.status(400).json({ error: 'Selected personnel must be a valid Inspector or Admin' });
      }
    }

    const insertRes = await db.query(
      `INSERT INTO inspections (extinguisher_id, scheduled_date, scheduled_time, status, inspector_id)
       VALUES ($1, $2, $3, 'Pending', $4) RETURNING *`,
      [id, scheduled_date, scheduled_time, inspector_id || null]
    );

    // Trigger Notification
    // Send email to inspector if assigned
    if (inspector_id) {
      const inspectorRes = await db.query('SELECT email, first_name FROM users WHERE id = $1', [inspector_id]);
      if (inspectorRes.rows.length > 0) {
        const inspector = inspectorRes.rows[0];
        const subject = 'New Inspection Scheduled - Action Required';
        const text = `Hello ${inspector.first_name}, you have been assigned to inspect extinguisher ${ext.serial_number} at ${ext.location} on ${scheduled_date} at ${scheduled_time}.`;
        const html = `
          <h2>New Inspection Assignment</h2>
          <p>Hello <strong>${inspector.first_name}</strong>,</p>
          <p>You have been assigned a new fire extinguisher inspection:</p>
          <ul>
            <li><strong>Extinguisher Serial:</strong> ${ext.serial_number}</li>
            <li><strong>Location:</strong> ${ext.location}</li>
            <li><strong>Date:</strong> ${scheduled_date}</li>
            <li><strong>Time:</strong> ${scheduled_time}</li>
          </ul>
          <p>Please update the system once the inspection is completed.</p>
        `;
        sendEmailNotification(inspector.email, subject, text, html);
      }
    }

    res.status(201).json({
      message: 'Inspection scheduled successfully',
      inspection: insertRes.rows[0]
    });
  } catch (error) {
    console.error('[EXTINGUISHER-SERVICE] Schedule inspection error:', error.message);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// 2. List Inspections (Paginated, Filters)
app.get('/api/extinguishers/inspections/all', authenticateJWT, async (req, res) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 10;
  const offset = (page - 1) * limit;
  const { status } = req.query;

  try {
    let queryStr = `
      SELECT i.*, e.serial_number, e.location, e.type as extinguisher_type,
             u.first_name as inspector_first_name, u.last_name as inspector_last_name
      FROM inspections i
      JOIN extinguishers e ON i.extinguisher_id = e.id
      LEFT JOIN users u ON i.inspector_id = u.id
    `;
    let countStr = 'SELECT COUNT(*) FROM inspections';
    const params = [];
    const countParams = [];
    let paramIndex = 1;

    if (status) {
      queryStr += ` WHERE i.status = $${paramIndex}`;
      countStr += ` WHERE status = $${paramIndex}`;
      params.push(status);
      countParams.push(status);
      paramIndex++;
    }

    queryStr += ` ORDER BY i.scheduled_date ASC, i.scheduled_time ASC LIMIT $${paramIndex++} OFFSET $${paramIndex}`;
    params.push(limit, offset);

    const dataRes = await db.query(queryStr, params);
    const countRes = await db.query(countStr, countParams);

    const totalCount = parseInt(countRes.rows[0].count);
    const totalPages = Math.ceil(totalCount / limit);

    res.status(200).json({
      data: dataRes.rows,
      pagination: {
        total: totalCount,
        page,
        limit,
        totalPages
      }
    });
  } catch (error) {
    console.error('[EXTINGUISHER-SERVICE] Get inspections error:', error.message);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// --- MAINTENANCE LOGGING ENDPOINTS ---

// 1. Log Maintenance Activity (Inspectors & Admins only)
app.post('/api/extinguishers/:id/maintenance', authenticateJWT, authorizeRoles(['Admin', 'Inspector']), async (req, res) => {
  const { id } = req.params; // extinguisher id
  const { action_taken, maintenance_date, issues_identified, notes } = req.body;

  if (!action_taken || !maintenance_date) {
    return res.status(400).json({ error: 'Action Taken and Maintenance Date are required' });
  }

  try {
    // Verify extinguisher exists
    const extRes = await db.query('SELECT serial_number FROM extinguishers WHERE id = $1', [id]);
    if (extRes.rows.length === 0) {
      return res.status(404).json({ error: 'Fire extinguisher not found' });
    }

    // Insert maintenance log
    const logRes = await db.query(
      `INSERT INTO maintenance_logs (extinguisher_id, inspector_id, action_taken, maintenance_date, issues_identified, notes)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [id, req.user.id, action_taken, maintenance_date, issues_identified || null, notes || null]
    );

    // Business Logic Auto-Updates:
    // 1. Update the extinguisher status to 'Active' (assuming maintenance resolved issues)
    await db.query(
      "UPDATE extinguishers SET status = 'Active', updated_at = CURRENT_TIMESTAMP WHERE id = $1",
      [id]
    );

    // 2. Find any pending inspections for this extinguisher and mark them as Completed
    await db.query(
      "UPDATE inspections SET status = 'Completed', inspector_id = $1, updated_at = CURRENT_TIMESTAMP WHERE extinguisher_id = $2 AND status = 'Pending'",
      [req.user.id, id]
    );

    res.status(201).json({
      message: 'Maintenance activity logged and extinguisher status set to Active',
      log: logRes.rows[0]
    });
  } catch (error) {
    console.error('[EXTINGUISHER-SERVICE] Log maintenance error:', error.message);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// 2. View Maintenance History for an Extinguisher
app.get('/api/extinguishers/:id/maintenance', authenticateJWT, async (req, res) => {
  const { id } = req.params;

  try {
    // Check if extinguisher exists
    const checkRes = await db.query('SELECT id FROM extinguishers WHERE id = $1', [id]);
    if (checkRes.rows.length === 0) {
      return res.status(404).json({ error: 'Fire extinguisher not found' });
    }

    const historyRes = await db.query(
      `SELECT m.*, u.first_name as inspector_first_name, u.last_name as inspector_last_name 
       FROM maintenance_logs m
       LEFT JOIN users u ON m.inspector_id = u.id
       WHERE m.extinguisher_id = $1 
       ORDER BY m.maintenance_date DESC`,
      [id]
    );

    res.status(200).json(historyRes.rows);
  } catch (error) {
    console.error('[EXTINGUISHER-SERVICE] Get maintenance history error:', error.message);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

app.listen(PORT, () => {
  console.log(`Extinguisher & Maintenance Service running on port ${PORT}`);
});
