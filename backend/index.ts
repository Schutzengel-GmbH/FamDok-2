import '../shared/sharedGlobals';
import express from 'express';
import cors from 'cors';
import FamilyRouter from './routes/familyRouter';
import CaseFormRouter from './routes/caseFormRouter';
import CaseFormResponseRouter from './routes/caseFormResponseRouter';
import UserRouter from './routes/userRouter';
import { MeRouter } from './routes/meRouter';
import { OrgRouter } from './routes/orgRouter';
import CaseRouter from './routes/caseRouter';
import GeneralFormRouter from './routes/generalFormRouter';
import passport from 'passport';
import { bearerStrategy } from './middleware/passport';
import { assertProductionSecrets, FRONTEND_BASE_URL } from './config';
import { superJsonMiddleware } from './middleware/superjson';
import { StatsRouter } from './routes/statsRouter';
import { SettingsRouter } from './routes/settingsRouter';
import { WarningsRouter } from './routes/warningsRouter';
import DocumentRouter from './routes/documentRouter';
import { DisabledKeyRouter, KeyRouter } from './routes/keyRouter';
import { ORG_ENCRYPTION_ENABLED } from './config';
import { assertEncryptionConfig } from './util/encryptionConfig';
import { requireOrgNotFrozen } from './middleware/orgFrozen';
import { startPersonalDataRetentionJob } from './util/personalDataRetentionJob';

const app = express();
const PORT = 3000;

app.use(
  cors({
    origin: FRONTEND_BASE_URL,
  })
);

// Rotation and migration send batches of ciphertext, well above express' 100 kB default
app.use(express.json({ limit: '10mb' }));
app.use(superJsonMiddleware);

passport.use(bearerStrategy);

app.use(
  '/family',
  passport.authenticate('bearer', { session: false }),
  requireOrgNotFrozen,
  FamilyRouter
);
app.use(
  '/case-form-definition',
  passport.authenticate('bearer', { session: false }),
  CaseFormRouter
);
app.use(
  '/case-form-response',
  passport.authenticate('bearer', { session: false }),
  requireOrgNotFrozen,
  CaseFormResponseRouter
);
app.use(
  '/user',
  passport.authenticate('bearer', { session: false }),
  UserRouter
);
app.use('/me', passport.authenticate('bearer', { session: false }), MeRouter);
app.use('/org', passport.authenticate('bearer', { session: false }), OrgRouter);
app.use(
  '/case',
  passport.authenticate('bearer', { session: false }),
  requireOrgNotFrozen,
  CaseRouter
);
app.use(
  '/general-form',
  passport.authenticate('bearer', { session: false }),
  GeneralFormRouter
);
app.use(
  '/stats',
  passport.authenticate('bearer', { session: false }),
  StatsRouter
);
app.use(
  '/settings',
  passport.authenticate('bearer', { session: false }),
  SettingsRouter
);
app.use(
  '/warnings',
  passport.authenticate('bearer', { session: false }),
  requireOrgNotFrozen,
  WarningsRouter
);
app.use(
  '/document',
  passport.authenticate('bearer', { session: false }),
  DocumentRouter
);

// Without ORG_ENCRYPTION_ENABLED only GET /keys/me answers, telling the frontend the feature is off
app.use(
  '/keys',
  passport.authenticate('bearer', { session: false }),
  ORG_ENCRYPTION_ENABLED ? KeyRouter : DisabledKeyRouter
);

assertProductionSecrets();

assertEncryptionConfig()
  .then(() => {
    startPersonalDataRetentionJob();
    app.listen(PORT, () => {
      console.log(`✅ Server läuft auf http://localhost:${PORT}`);
    });
  })
  .catch((e) => {
    console.error(`❌ ${e instanceof Error ? e.message : e}`);
    process.exit(1);
  });
