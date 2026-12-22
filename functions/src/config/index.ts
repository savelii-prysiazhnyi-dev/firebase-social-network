import { algoliaConfig } from './algolia.config.js';
import { appConfig } from './app.config.js';
import { firebaseConfig } from './firebase.config.js';

export { algoliaConfig, appConfig, firebaseConfig };

export const configLoaders = [appConfig, firebaseConfig, algoliaConfig];
