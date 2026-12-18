import admin from 'firebase-admin';
import type { VercelRequest, VercelResponse } from '@vercel/node';

const DATABASE_ID = process.env.FIREBASE_DATABASE_ID || process.env.VITE_FIREBASE_DATABASE_ID || '';
const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || 'gen-lang-client-0268064572';

if (!admin.apps.length) {
  const saVar = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (saVar) {
    try {
      const serviceAccount = JSON.parse(saVar);
      if (typeof serviceAccount.private_key === 'string') {
        serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, '\n');
      }
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
        projectId: serviceAccount.project_id || PROJECT_ID,
      });
    } catch (error) {
      console.error('Erreur fatale initialisation Firebase Admin (Planning):', error);
      throw error;
    }
  } else if (process.env.NODE_ENV === 'production') {
    throw new Error('FIREBASE_SERVICE_ACCOUNT is required in production');
  } else {
    admin.initializeApp({ projectId: PROJECT_ID });
  }
}

const db = DATABASE_ID ? admin.firestore(DATABASE_ID) : admin.firestore();

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({
      error: 'Méthode non autorisée',
      message: 'Utilisez POST pour enregistrer votre planning',
    });
  }

  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        error: 'Non autorisé',
        message: 'Token Bearer manquant',
      });
    }

    const idToken = authHeader.slice('Bearer '.length).trim();
    const decodedToken = await admin.auth().verifyIdToken(idToken);
    const uid = decodedToken.uid;

    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const planning = body?.planning;

    if (!planning || typeof planning !== 'object' || Array.isArray(planning)) {
      return res.status(400).json({
        error: 'Validation échouée',
        message: 'Les données de planning sont absentes ou invalides',
      });
    }

    await db
      .collection('users')
      .doc(uid)
      .set(
        {
          planning,
          lastPlanningUpdate: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

    return res.status(200).json({
      success: true,
      message: 'Planning enregistré avec succès dans votre profil',
    });
  } catch (error) {
    console.error('Erreur handler planning:', error);

    const code = (error as { code?: string })?.code;
    if (code?.startsWith('auth/')) {
      return res.status(401).json({
        error: 'Authentification invalide',
        message: 'Token Firebase expiré ou invalide',
      });
    }

    return res.status(500).json({
      error: 'Erreur Serveur Interne',
      message: "Impossible d'enregistrer le planning",
    });
  }
}
