import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { type App, getApps, initializeApp } from 'firebase-admin/app';
import { type Auth, getAuth } from 'firebase-admin/auth';
import { type Firestore, getFirestore } from 'firebase-admin/firestore';
import { type Storage, getStorage } from 'firebase-admin/storage';
import { firebaseConfig } from '../config/firebase.config.js';

@Injectable()
export class FirebaseAdminService {
  readonly app: App;
  readonly auth: Auth;
  readonly firestore: Firestore;
  readonly storage: Storage;

  constructor(
    @Inject(firebaseConfig.KEY)
    config: ConfigType<typeof firebaseConfig>,
  ) {
    const existingApps = getApps();
    this.app =
      existingApps.length > 0
        ? existingApps[0]
        : initializeApp({
            projectId: config.projectId,
            storageBucket: config.storageBucket,
          });

    this.auth = getAuth(this.app);
    this.firestore = getFirestore(this.app);
    this.storage = getStorage(this.app);
  }
}
