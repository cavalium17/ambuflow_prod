import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import fs from 'fs';
import { getFiveNearbyRestaurants } from './services/restaurantService';

const currentDirname = typeof __dirname !== 'undefined' ? __dirname : process.cwd();

// Read Firebase config
const firebaseConfigPath = path.join(currentDirname, 'firebase-applet-config.json');
const firebaseConfig = fs.existsSync(firebaseConfigPath)
  ? JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8'))
  : (fs.existsSync(path.join(process.cwd(), 'firebase-applet-config.json'))
      ? JSON.parse(fs.readFileSync(path.join(process.cwd(), 'firebase-applet-config.json'), 'utf8'))
      : {});

const CUSTOM_DATABASE_ID =
  process.env.FIREBASE_DATABASE_ID ||
  process.env.VITE_FIREBASE_DATABASE_ID ||
  firebaseConfig.firestoreDatabaseId ||
  '';

const PROJECT_ID =
  process.env.FIREBASE_PROJECT_ID ||
  process.env.VITE_FIREBASE_PROJECT_ID ||
  firebaseConfig.projectId ||
  'gen-lang-client-0268064572';

// Initialize Firebase Admin (Default App)
let adminApp;
const saVar = process.env.FIREBASE_SERVICE_ACCOUNT;

if (getApps().length === 0) {
  if (saVar) {
    try {
      const serviceAccount = JSON.parse(saVar);
      if (serviceAccount && typeof serviceAccount.private_key === 'string') {
        serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, '\n');
      }

      adminApp = initializeApp({
        credential: cert(serviceAccount),
        projectId: serviceAccount.project_id || PROJECT_ID,
      });
      console.log(`Main Server: Initialized with service account for project ${serviceAccount.project_id || PROJECT_ID}`);
    } catch (e: any) {
      console.error('Main Server: Failed to parse FIREBASE_SERVICE_ACCOUNT:', e?.message);
      throw e;
    }
  } else if (process.env.NODE_ENV === 'production') {
    throw new Error('FIREBASE_SERVICE_ACCOUNT is required in production');
  } else {
    console.warn(`Main Server: FIREBASE_SERVICE_ACCOUNT is missing for project '${PROJECT_ID}', falling back to ADC.`);
    adminApp = initializeApp({ projectId: PROJECT_ID });
  }
} else {
  adminApp = getApps()[0];
}

const adminAuth = getAuth(adminApp);

let db: ReturnType<typeof getFirestore>;
try {
  db = CUSTOM_DATABASE_ID ? getFirestore(adminApp, CUSTOM_DATABASE_ID) : getFirestore(adminApp);
  console.log(`Main Server: Firestore initialized for database ${CUSTOM_DATABASE_ID || '(default)'}`);
} catch (e: any) {
  console.error(`Main Server: CRITICAL - Failed to initialize Firestore with ID ${CUSTOM_DATABASE_ID}:`, e?.message);
  db = getFirestore(adminApp);
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '1mb' }));

  app.get('/api/test', (_req, res) => {
    res.json({ message: 'Hello from AmbuFlow API' });
  });

  // RESTAURANTS SEARCH PROXY
  app.post('/api/restaurants', async (req, res) => {
    try {
      const { vehicleType, latitude, longitude, modeTransport, maxDurationMinutes } = req.body || {};

      const vType = typeof vehicleType === 'string' ? vehicleType : 'AMBU';
      const lat = typeof latitude === 'number' && Number.isFinite(latitude) ? latitude : 44.837789;
      const lng = typeof longitude === 'number' && Number.isFinite(longitude) ? longitude : -0.57918;
      const mTransport =
        modeTransport === 'A_PIED' || modeTransport === 'EN_VOITURE' ? modeTransport : 'EN_VOITURE';
      const maxTime =
        typeof maxDurationMinutes === 'number' && Number.isFinite(maxDurationMinutes)
          ? Math.min(Math.max(maxDurationMinutes, 1), 120)
          : 10;

      const restaurants = await getFiveNearbyRestaurants(vType, lat, lng, mTransport, maxTime);
      res.status(200).json({ success: true, restaurants });
    } catch (error: any) {
      console.error('API error searching restaurants:', error);
      res.status(500).json({ success: false, error: 'Internal Server Error' });
    }
  });

  // SAVE PLANNING (authentifié par jeton Firebase)
  app.post('/api/save-planning', async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Token Bearer manquant' });
      }

      const idToken = authHeader.slice('Bearer '.length).trim();
      const decodedToken = await adminAuth.verifyIdToken(idToken);
      const uid = decodedToken.uid;

      const { planning } = req.body || {};
      if (!planning || typeof planning !== 'object' || Array.isArray(planning)) {
        return res.status(400).json({ error: 'Les données de planning sont absentes ou invalides' });
      }

      await db
        .collection('users')
        .doc(uid)
        .set(
          {
            planning,
            lastPlanningUpdate: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );

      res.status(200).json({ success: true, message: 'Planning saved successfully' });
    } catch (error: any) {
      console.error('Planning Save Error:', error);
      const code = error?.code;
      if (typeof code === 'string' && code.startsWith('auth/')) {
        return res.status(401).json({ error: 'Token Firebase expiré ou invalide' });
      }
      res.status(500).json({ error: 'Internal Server Error' });
    }
  });

  // Vite integration
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*all', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
