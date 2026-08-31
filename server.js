require('dotenv').config();
const express = require('express');
const cors = require('cors');

const publicRoutes = require('./routes/public');
const voteRoutes = require('./routes/votes');
const adminRoutes = require('./routes/admin');
const applicationRoutes = require('./routes/applications');
const webhookRoutes = require('./routes/webhook');
const supportRoutes = require('./routes/support');

const app = express();
app.use(cors());
app.use(express.json());

app.get('/', (req, res) => res.json({ status: 'KPEA API running' }));

app.use('/api', publicRoutes);
app.use('/api/vote', voteRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/applications', applicationRoutes);
app.use('/api/webhook', webhookRoutes);
app.use('/api/support', supportRoutes);

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log(`KPEA backend listening on port ${PORT}`));
