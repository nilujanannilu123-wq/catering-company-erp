const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');
const env = require('./src/config/env');
const routes = require('./src/routes');
const { notFound, errorHandler } = require('./src/middleware/error');

const app = express();
// behind nginx / a load balancer: needed for correct client IPs (rate limit, audit log) and secure cookies
if (process.env.TRUST_PROXY === 'true') app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: { useDefaults: true, directives: {
  'upgrade-insecure-requests': env.nodeEnv === 'production' ? [] : null } } }));
app.use(cors({ origin: env.corsOrigin, credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
if (env.nodeEnv !== 'test') app.use(morgan('combined'));

app.use('/api', routes);
app.use(express.static(path.join(__dirname, '../frontend'))); // SPA files (index.html at /)
app.use(notFound);
app.use(errorHandler);

module.exports = app;
