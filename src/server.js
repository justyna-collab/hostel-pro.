import express from 'express';
import cors from 'cors';
import bodyParser from 'body-parser';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import fetch from 'node-fetch'; // Required for cloud sync

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DB_PATH = path.join(__dirname, 'db.json');

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(bodyParser.json());

// ☁️ Cloud Persistence Configuration (Optional environment variables)
const BIN_ID = process.env.JSONBIN_BIN_ID;
const API_KEY = process.env.JSONBIN_API_KEY;

// Helper to read DB
const readDB = async () => {
    if (BIN_ID && API_KEY) {
        try {
            const res = await fetch(`https://api.jsonbin.io/v3/b/${BIN_ID}/latest`, {
                headers: { 'X-Master-Key': API_KEY }
            });
            const data = await res.json();
            return data.record;
        } catch (e) {
            console.error("Cloud Read Error, using local", e);
        }
    }
    return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
};

// Helper to write DB
const writeDB = async (data) => {
    fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
    if (BIN_ID && API_KEY) {
        try {
            await fetch(`https://api.jsonbin.io/v3/b/${BIN_ID}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json', 'X-Master-Key': API_KEY },
                body: JSON.stringify(data)
            });
        } catch (e) { console.error("Cloud Write Error", e); }
    }
};

// API Routes
app.get('/api/data', async (req, res) => {
    res.json(await readDB());
});

app.put('/api/data', async (req, res) => {
    await writeDB(req.body);
    res.json({ message: 'Database updated' });
});

app.post('/api/rentals', async (req, res) => {
    const db = await readDB();
    const newRental = { ...req.body, id: Date.now().toString() };
    db.rentals.push(newRental);
    await writeDB(db);
    res.json(newRental);
});

app.put('/api/rentals/:id', async (req, res) => {
    const db = await readDB();
    const index = db.rentals.findIndex(r => r.id === req.params.id);
    if (index !== -1) {
        db.rentals[index] = { ...db.rentals[index], ...req.body };
        await writeDB(db);
        res.json(db.rentals[index]);
    } else { res.status(404).json({ error: 'Not found' }); }
});

app.put('/api/rooms/:number', async (req, res) => {
    const db = await readDB();
    const { locationId, ...update } = req.body;
    const location = db.locations.find(l => l.id === (locationId || 'l1'));
    const room = location?.rooms.find(r => r.number === req.params.number);
    if (room) {
        Object.assign(room, update);
        await writeDB(db);
        res.json(room);
    } else { res.status(404).json({ error: 'Room not found' }); }
});

app.post('/api/rooms', async (req, res) => {
    const db = await readDB();
    const { locationId, ...newRoom } = req.body;
    const location = db.locations.find(l => l.id === (locationId || 'l1'));
    if (location) {
        location.rooms.push(newRoom);
        await writeDB(db);
        res.json(newRoom);
    } else { res.status(404).json({ error: 'Location not found' }); }
});

app.post('/api/checkout/:id', async (req, res) => {
    const db = await readDB();
    const index = db.rentals.findIndex(r => r.id === req.params.id);
    if (index !== -1) {
        const rental = db.rentals[index];
        const archivedRental = { 
            ...rental, 
            checkoutDate: new Date().toISOString(), 
            status: 'archived',
            type: rental.locationId === 'l1' ? 'hostel' : 'apartment_room'
        };
        db.archive.push(archivedRental);
        const loc = db.locations.find(l => l.id === rental.locationId);
        const room = loc?.rooms.find(r => r.number === rental.roomNumber);
        if (room) room.status = 'dirty';
        db.rentals.splice(index, 1);
        await writeDB(db);
        res.json(archivedRental);
    } else { res.status(404).json({ error: 'Not found' }); }
});

app.post('/api/maintenance', async (req, res) => {
    const db = await readDB();
    const issue = { ...req.body, id: Date.now().toString(), status: 'pending', createdAt: new Date().toISOString() };
    db.maintenance.push(issue);
    await writeDB(db);
    res.json(issue);
});

app.put('/api/maintenance/:id', async (req, res) => {
    const db = await readDB();
    const index = db.maintenance.findIndex(m => m.id === req.params.id);
    if (index !== -1) {
        db.maintenance[index] = { ...db.maintenance[index], ...req.body };
        await writeDB(db);
        res.json(db.maintenance[index]);
    } else { res.status(404).json({ error: 'Not found' }); }
});

app.delete('/api/maintenance/:id', async (req, res) => {
    const db = await readDB();
    db.maintenance = db.maintenance.filter(m => m.id !== req.params.id);
    await writeDB(db);
    res.json({ message: 'Deleted' });
});

app.put('/api/apartments/:id', async (req, res) => {
    const db = await readDB();
    const apt = db.apartments.find(a => a.id === req.params.id);
    if (apt) {
        Object.assign(apt, req.body);
        await writeDB(db);
        res.json(apt);
    } else { res.status(404).json({ error: 'Apartment not found' }); }
});

app.post('/api/apartments', async (req, res) => {
    const db = await readDB();
    const newApt = { ...req.body, id: Date.now().toString() };
    if (!db.apartments) db.apartments = [];
    db.apartments.push(newApt);
    await writeDB(db);
    res.json(newApt);
});

// 🌐 Serve Frontend for Cloud Deployment
const DIST_PATH = path.join(__dirname, 'dist');
if (fs.existsSync(DIST_PATH)) {
    app.use(express.static(DIST_PATH));
    app.get('*', (req, res) => {
        if (!req.path.startsWith('/api')) {
            res.sendFile(path.join(DIST_PATH, 'index.html'));
        }
    });
}

app.listen(PORT, '0.0.0.0', () => {
    console.log(`Cloud-ready server running on port ${PORT}`);
});
