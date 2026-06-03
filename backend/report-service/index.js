const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const path = require('path');
const PDFDocument = require('pdfkit');
const db = require('./db');

require('dotenv').config({ path: path.join(__dirname, '../../.env') });

const app = reportApp = express();
const PORT = process.env.PORT || 5003;
const JWT_SECRET = process.env.JWT_SECRET || 'tzw_secret_jwt_key_2026_safe';

app.use(cors());
app.use(express.json());

// Log middleware
app.use((req, res, next) => {
  console.log(`[REPORT-SERVICE] ${req.method} ${req.url}`);
  next();
});

// Authentication Middleware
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

// Helper: Convert data array to CSV format
function convertToCSV(data, headers, displayNames) {
  const headerLine = displayNames.join(',');
  const rowLines = data.map(row => 
    headers.map(header => {
      let val = row[header];
      if (val === null || val === undefined) return '';
      if (val instanceof Date) val = val.toISOString().split('T')[0];
      val = val.toString().replace(/"/g, '""');
      if (val.includes(',') || val.includes('\n') || val.includes('"')) {
        val = `"${val}"`;
      }
      return val;
    }).join(',')
  );
  return [headerLine, ...rowLines].join('\r\n');
}

// --- REPORT STATISTICS API ENDPOINTS ---

// 1. Inventory Report Statistics
app.get('/api/reports/inventory', authenticateJWT, async (req, res) => {
  try {
    const totalRes = await db.query('SELECT COUNT(*) FROM extinguishers');
    const typeRes = await db.query('SELECT type, COUNT(*) FROM extinguishers GROUP BY type');
    const statusRes = await db.query('SELECT status, COUNT(*) FROM extinguishers GROUP BY status');
    
    // Group installation counts by year
    const yearRes = await db.query(
      `SELECT EXTRACT(YEAR FROM installation_date)::TEXT as year, COUNT(*) 
       FROM extinguishers 
       GROUP BY year 
       ORDER BY year DESC`
    );

    res.status(200).json({
      totalCount: parseInt(totalRes.rows[0].count),
      byType: typeRes.rows.reduce((acc, row) => ({ ...acc, [row.type]: parseInt(row.count) }), {}),
      byStatus: statusRes.rows.reduce((acc, row) => ({ ...acc, [row.status]: parseInt(row.count) }), {}),
      byYear: yearRes.rows.reduce((acc, row) => ({ ...acc, [row.year]: parseInt(row.count) }), {})
    });
  } catch (error) {
    console.error('[REPORT-SERVICE] Inventory report error:', error.message);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// 2. Inspection Report Statistics
app.get('/api/reports/inspections', authenticateJWT, async (req, res) => {
  try {
    const countsRes = await db.query('SELECT status, COUNT(*) FROM inspections GROUP BY status');
    
    const recentRes = await db.query(
      `SELECT i.id, i.scheduled_date, i.scheduled_time, i.status, 
              e.serial_number, e.location,
              u.first_name, u.last_name
       FROM inspections i
       JOIN extinguisher_assignments ea ON i.assignment_id = ea.id
       JOIN extinguishers e ON ea.extinguisher_id = e.id
       LEFT JOIN users u ON ea.inspector_id = u.id
       ORDER BY i.created_at DESC LIMIT 5`
    );

    const counts = countsRes.rows.reduce((acc, row) => ({ ...acc, [row.status.toLowerCase()]: parseInt(row.count) }), { pending: 0, completed: 0, overdue: 0 });

    res.status(200).json({
      counts,
      recent: recentRes.rows
    });
  } catch (error) {
    console.error('[REPORT-SERVICE] Inspection report error:', error.message);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// 3. Compliance Report Statistics
app.get('/api/reports/compliance', authenticateJWT, async (req, res) => {
  try {
    const totalRes = await db.query('SELECT COUNT(*) FROM extinguishers');
    const total = parseInt(totalRes.rows[0].count);

    if (total === 0) {
      return res.status(200).json({
        expiredCount: 0,
        upcomingExpiryCount: 0,
        compliantCount: 0,
        complianceRate: 100
      });
    }

    const expiredRes = await db.query(
      "SELECT COUNT(*) FROM extinguishers WHERE expiry_date < CURRENT_DATE OR status = 'Expired'"
    );
    const upcomingRes = await db.query(
      "SELECT COUNT(*) FROM extinguishers WHERE expiry_date >= CURRENT_DATE AND expiry_date <= CURRENT_DATE + INTERVAL '30 days' AND status <> 'Expired'"
    );
    const compliantRes = await db.query(
      "SELECT COUNT(*) FROM extinguishers WHERE expiry_date >= CURRENT_DATE AND status = 'Active'"
    );

    const expiredCount = parseInt(expiredRes.rows[0].count);
    const upcomingExpiryCount = parseInt(upcomingRes.rows[0].count);
    const compliantCount = parseInt(compliantRes.rows[0].count);
    const complianceRate = Math.round((compliantCount / total) * 100);

    res.status(200).json({
      expiredCount,
      upcomingExpiryCount,
      compliantCount,
      complianceRate
    });
  } catch (error) {
    console.error('[REPORT-SERVICE] Compliance report error:', error.message);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// 4. Maintenance Report Statistics
app.get('/api/reports/maintenance', authenticateJWT, async (req, res) => {
  try {
    const totalRes = await db.query('SELECT COUNT(*) FROM maintenance_logs');
    
    const freqRes = await db.query(
      `SELECT e.type, COUNT(m.id) as count 
       FROM maintenance_logs m
       JOIN extinguishers e ON m.extinguisher_id = e.id
       GROUP BY e.type`
    );

    const recentRes = await db.query(
      `SELECT m.id, m.action_taken, m.maintenance_date, m.issues_identified,
              e.serial_number, e.location,
              u.first_name, u.last_name
       FROM maintenance_logs m
       JOIN extinguishers e ON m.extinguisher_id = e.id
       LEFT JOIN users u ON m.inspector_id = u.id
       ORDER BY m.maintenance_date DESC LIMIT 5`
    );

    res.status(200).json({
      totalLogs: parseInt(totalRes.rows[0].count),
      frequencyByType: freqRes.rows.reduce((acc, row) => ({ ...acc, [row.type]: parseInt(row.count) }), {}),
      recent: recentRes.rows
    });
  } catch (error) {
    console.error('[REPORT-SERVICE] Maintenance report error:', error.message);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// --- EXPORT ENDPOINTS ---

// 1. Export CSV
app.get('/api/reports/export/csv', authenticateJWT, async (req, res) => {
  const { report } = req.query; // 'inventory' | 'inspections' | 'compliance' | 'maintenance'

  if (!report) {
    return res.status(400).json({ error: 'Report type is required (query parameter "report")' });
  }

  try {
    let csvData = '';
    let filename = `report_${report}_${new Date().toISOString().split('T')[0]}.csv`;

    if (report === 'inventory') {
      const dataRes = await db.query('SELECT id, serial_number, location, type, size, installation_date, expiry_date, status FROM extinguishers ORDER BY serial_number');
      const headers = ['id', 'serial_number', 'location', 'type', 'size', 'installation_date', 'expiry_date', 'status'];
      const displayNames = ['ID', 'Serial Number', 'Location', 'Type', 'Size', 'Installation Date', 'Expiry Date', 'Status'];
      csvData = convertToCSV(dataRes.rows, headers, displayNames);
      
    } else if (report === 'inspections') {
      const dataRes = await db.query(
        `SELECT i.id, e.serial_number as extinguisher_serial, e.location, i.scheduled_date, i.scheduled_time, i.status,
                u.first_name || ' ' || u.last_name as inspector_name
         FROM inspections i
         JOIN extinguisher_assignments ea ON i.assignment_id = ea.id
         JOIN extinguishers e ON ea.extinguisher_id = e.id
         LEFT JOIN users u ON ea.inspector_id = u.id
         ORDER BY i.scheduled_date ASC`
      );
      const headers = ['id', 'extinguisher_serial', 'location', 'scheduled_date', 'scheduled_time', 'status', 'inspector_name'];
      const displayNames = ['ID', 'Extinguisher Serial', 'Location', 'Scheduled Date', 'Scheduled Time', 'Status', 'Inspector Name'];
      csvData = convertToCSV(dataRes.rows, headers, displayNames);

    } else if (report === 'compliance') {
      const dataRes = await db.query(
        `SELECT serial_number, location, type, size, expiry_date, status,
                CASE 
                  WHEN expiry_date < CURRENT_DATE THEN 0
                  ELSE (expiry_date - CURRENT_DATE)
                END as days_remaining
         FROM extinguishers 
         ORDER BY expiry_date ASC`
      );
      const headers = ['serial_number', 'location', 'type', 'size', 'expiry_date', 'status', 'days_remaining'];
      const displayNames = ['Serial Number', 'Location', 'Type', 'Size', 'Expiry Date', 'Status', 'Days Remaining'];
      csvData = convertToCSV(dataRes.rows, headers, displayNames);

    } else if (report === 'maintenance') {
      const dataRes = await db.query(
        `SELECT m.id, e.serial_number as extinguisher_serial, u.first_name || ' ' || u.last_name as inspector_name,
                m.action_taken, m.maintenance_date, m.issues_identified, m.notes
         FROM maintenance_logs m
         JOIN extinguishers e ON m.extinguisher_id = e.id
         LEFT JOIN users u ON m.inspector_id = u.id
         ORDER BY m.maintenance_date DESC`
      );
      const headers = ['id', 'extinguisher_serial', 'inspector_name', 'action_taken', 'maintenance_date', 'issues_identified', 'notes'];
      const displayNames = ['ID', 'Extinguisher Serial', 'Inspector Name', 'Action Taken', 'Maintenance Date', 'Issues Identified', 'Notes'];
      csvData = convertToCSV(dataRes.rows, headers, displayNames);

    } else {
      return res.status(400).json({ error: 'Invalid report type. Choose inventory, inspections, compliance, or maintenance' });
    }

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.status(200).send(csvData);
  } catch (error) {
    console.error('[REPORT-SERVICE] Export CSV error:', error.message);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// 2. Export PDF
app.get('/api/reports/export/pdf', authenticateJWT, async (req, res) => {
  const { report } = req.query; // 'inventory' | 'inspections' | 'compliance' | 'maintenance'

  if (!report) {
    return res.status(400).json({ error: 'Report type is required (query parameter "report")' });
  }

  try {
    let queryData = [];
    let title = '';
    
    if (report === 'inventory') {
      const dataRes = await db.query('SELECT serial_number, location, type, size, status FROM extinguishers ORDER BY serial_number');
      queryData = dataRes.rows;
      title = 'Fire Extinguisher Inventory Report';
    } else if (report === 'inspections') {
      const dataRes = await db.query(
        `SELECT e.serial_number, e.location, i.scheduled_date::TEXT as date, i.scheduled_time::TEXT as time, i.status
         FROM inspections i
         JOIN extinguisher_assignments ea ON i.assignment_id = ea.id
         JOIN extinguishers e ON ea.extinguisher_id = e.id
         ORDER BY i.scheduled_date ASC`
      );
      queryData = dataRes.rows;
      title = 'Scheduled Inspections Report';
    } else if (report === 'compliance') {
      const dataRes = await db.query(
        `SELECT serial_number, location, type, expiry_date::TEXT as expiry, status
         FROM extinguishers 
         ORDER BY expiry_date ASC`
      );
      queryData = dataRes.rows;
      title = 'Safety Compliance Status Report';
    } else if (report === 'maintenance') {
      const dataRes = await db.query(
        `SELECT e.serial_number, m.action_taken, m.maintenance_date::TEXT as date, m.issues_identified, 
                u.first_name || ' ' || u.last_name as inspector
         FROM maintenance_logs m
         JOIN extinguishers e ON m.extinguisher_id = e.id
         LEFT JOIN users u ON m.inspector_id = u.id
         ORDER BY m.maintenance_date DESC`
      );
      queryData = dataRes.rows;
      title = 'Extinguisher Maintenance Logs Report';
    } else {
      return res.status(400).json({ error: 'Invalid report type' });
    }

    const doc = new PDFDocument({ margin: 30 });
    const filename = `report_${report}_${new Date().toISOString().split('T')[0]}.pdf`;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    
    doc.pipe(res);

    // PDF Styling & Header
    doc.fillColor('#d32f2f').fontSize(24).text('TZW LTD - FIRE SAFETY MANAGEMENT', { align: 'center' });
    doc.fillColor('#333333').fontSize(14).text(title, { align: 'center' });
    doc.fontSize(10).text(`Generated on: ${new Date().toLocaleString()}`, { align: 'center' });
    doc.moveDown(2);

    // Summary Statistics
    doc.fontSize(12).fillColor('#111111').text(`Total Records: ${queryData.length}`, { underline: true });
    doc.moveDown();

    // Table Columns & Rows
    if (queryData.length > 0) {
      const headers = Object.keys(queryData[0]);
      
      // Calculate columns width
      const colWidth = Math.floor((550) / headers.length);
      let currentY = doc.y;

      // Draw table header
      doc.fontSize(9).fillColor('#ffffff');
      headers.forEach((h, index) => {
        const xPos = 30 + (index * colWidth);
        // Header background box
        doc.rect(xPos, currentY - 5, colWidth, 18).fill('#d32f2f');
        doc.fillColor('#ffffff').text(h.toUpperCase().replace('_', ' '), xPos + 4, currentY);
      });
      doc.moveDown(1.5);
      
      // Draw rows
      let alternateRow = false;
      queryData.forEach(row => {
        if (doc.y > 700) {
          doc.addPage();
          currentY = 50;
          
          // Re-draw headers on new page
          doc.fontSize(9).fillColor('#ffffff');
          headers.forEach((h, index) => {
            const xPos = 30 + (index * colWidth);
            doc.rect(xPos, currentY - 5, colWidth, 18).fill('#d32f2f');
            doc.fillColor('#ffffff').text(h.toUpperCase().replace('_', ' '), xPos + 4, currentY);
          });
          doc.moveDown(1.5);
        }
        
        currentY = doc.y;
        alternateRow = !alternateRow;
        
        headers.forEach((h, index) => {
          const xPos = 30 + (index * colWidth);
          // Highlight alternate rows with light gray
          if (alternateRow) {
            doc.rect(xPos, currentY - 3, colWidth, 14).fill('#f9f9f9');
          }
          let textVal = row[h] ? row[h].toString() : 'N/A';
          if (textVal.length > 25) {
            textVal = textVal.substring(0, 22) + '...';
          }
          doc.fillColor('#333333').text(textVal, xPos + 4, currentY);
        });
        doc.moveDown(1.2);
      });
    } else {
      doc.fontSize(12).fillColor('#666666').text('No records found for this reporting period.', { align: 'center' });
    }

    doc.end();
  } catch (error) {
    console.error('[REPORT-SERVICE] Export PDF error:', error.message);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

app.listen(PORT, () => {
  console.log(`Reporting Service running on port ${PORT}`);
});
