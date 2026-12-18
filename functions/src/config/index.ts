import { appConfig } from './app.config.js';
import { firebaseConfig } from './firebase.config.js';

export { appConfig, firebaseConfig };

export const configLoaders = [appConfig, firebaseConfig];
