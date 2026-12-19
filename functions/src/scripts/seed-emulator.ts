import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { computeHotScore } from '../posts/utils/hot-score.util.js';
import { buildSearchTokens } from '../posts/utils/search-tokens.util.js';

const DEFAULT_PROJECT_ID = 'demo-twitter-app';
const DEFAULT_AUTH_HOST = '127.0.0.1:9099';
const DEFAULT_FIRESTORE_HOST = '127.0.0.1:8080';
const SEED_PASSWORD = 'Password123!';

interface SeedUser {
  uid: string;
  email: string;
  firstName: string;
  lastName: string;
  bio: string;
  joinedDaysAgo: number;
}

interface SeedComment {
  id: string;
  authorUid: string;
  text: string;
  minutesAfterPost: number;
  isEdited?: boolean;
  isDeleted?: boolean;
  replies?: Array<{
    id: string;
    authorUid: string;
    text: string;
    minutesAfterPost: number;
    isEdited?: boolean;
  }>;
}

interface SeedPost {
  id: string;
  authorUid: string;
  title: string;
  text: string;
  hoursAgo: number;
  likes: string[];
  dislikes: string[];
  comments: SeedComment[];
}

const SEED_USERS: SeedUser[] = [
  {
    uid: 'seed-user-maya',
    email: 'maya@chirp.dev',
    firstName: 'Maya',
    lastName: 'Lin',
    bio: 'Systems engineer writing about distributed databases, TypeScript, and clean dark interfaces.',
    joinedDaysAgo: 45,
  },
  {
    uid: 'seed-user-liam',
    email: 'liam@chirp.dev',
    firstName: 'Liam',
    lastName: 'Okafor',
    bio: 'Frontend architect obsessed with accessibility, motion physics, and sub-second page loads.',
    joinedDaysAgo: 38,
  },
  {
    uid: 'seed-user-sofia',
    email: 'sofia@chirp.dev',
    firstName: 'Sofia',
    lastName: 'Alvarez',
    bio: 'Cloud infrastructure & Firebase enthusiast. Building serverless apps that actually stay fast.',
    joinedDaysAgo: 30,
  },
  {
    uid: 'seed-user-noah',
    email: 'noah@chirp.dev',
    firstName: 'Noah',
    lastName: 'Kowalski',
    bio: 'Product designer & indie maker. Sketching in monochrome, shipping in small atomic commits.',
    joinedDaysAgo: 21,
  },
  {
    uid: 'seed-user-aria',
    email: 'aria@chirp.dev',
    firstName: 'Aria',
    lastName: 'Patel',
    bio: 'Full-stack developer, espresso tinkerer, and occasional open-source maintainer.',
    joinedDaysAgo: 12,
  },
];

const SEED_POSTS: SeedPost[] = [
  {
    id: 'seed-post-01',
    authorUid: 'seed-user-maya',
    title: 'Why transactional counters matter more than people think',
    text: 'Every time I review a social feed prototype, someone updates likesCount with a read-then-write outside a transaction.\n\nIt looks completely fine when one developer clicks a button in localhost. The moment two users react simultaneously — or someone double-clicks on a flaky mobile connection — the counter drifts permanently and mutual exclusivity breaks.\n\nWrapping the reaction document and the denormalized counter in a single Firestore transaction takes 30 lines of code and eliminates an entire class of production bugs. Even better: you can recompute the time-decay hotScore in the exact same atomic commit so your ranked feed never goes stale.',
    hoursAgo: 4,
    likes: [
      'seed-user-liam',
      'seed-user-sofia',
      'seed-user-noah',
      'seed-user-aria',
    ],
    dislikes: [],
    comments: [
      {
        id: 'seed-c-01-1',
        authorUid: 'seed-user-sofia',
        text: '100% this. And testing it with Promise.all against the Firestore Emulator catches contention issues before you ever deploy.',
        minutesAfterPost: 18,
        replies: [
          {
            id: 'seed-c-01-1-r1',
            authorUid: 'seed-user-maya',
            text: 'Exactly! Our e2e suite fires 4 concurrent reactions on the same post and asserts exact counts.',
            minutesAfterPost: 25,
          },
          {
            id: 'seed-c-01-1-r2',
            authorUid: 'seed-user-liam',
            text: 'Pairing that with optimistic UI updates on the client gives you instant feedback AND strict server consistency.',
            minutesAfterPost: 34,
          },
        ],
      },
      {
        id: 'seed-c-01-2',
        authorUid: 'seed-user-noah',
        text: '[deleted]',
        minutesAfterPost: 42,
        isDeleted: true,
        replies: [
          {
            id: 'seed-c-01-2-r1',
            authorUid: 'seed-user-aria',
            text: 'Replying here so we can verify soft-deleted parent comments still preserve thread context!',
            minutesAfterPost: 50,
          },
        ],
      },
    ],
  },
  {
    id: 'seed-post-02',
    authorUid: 'seed-user-liam',
    title: 'Dark mode design notes: borders beat heavy drop shadows',
    text: 'On near-black canvases (#09090b), traditional drop shadows vanish into the background. Instead, stepping surface luminance gently (#0c0c0f -> #111114 -> #18181c) with 1px translucent white borders (7% opacity) and a faint 1px top inset highlight gives cards crisp physical separation without visual noise.',
    hoursAgo: 1,
    likes: ['seed-user-maya', 'seed-user-noah', 'seed-user-aria'],
    dislikes: [],
    comments: [
      {
        id: 'seed-c-02-1',
        authorUid: 'seed-user-noah',
        text: 'Self-hosting Inter Variable with cv11 + ss03 also makes a huge difference on dark surfaces.',
        minutesAfterPost: 15,
        isEdited: true,
      },
    ],
  },
  {
    id: 'seed-post-03',
    authorUid: 'seed-user-sofia',
    title: 'Running NestJS 12 inside a single Firebase Cloud Function v2',
    text: 'Memoizing app.init() on a module-scoped ExpressAdapter lets NestJS handle warm requests in milliseconds while keeping local standalone dev (main.ts), Cloud Functions (index.ts), and Supertest e2e tests sharing the exact same configureApp(app) pipeline.\n\nRemember to set trust proxy to 1 because Firebase Hosting and Google Front End sit in front of your function, and never call app.listen() in the Cloud Function entrypoint.',
    hoursAgo: 7,
    likes: ['seed-user-maya', 'seed-user-liam', 'seed-user-aria'],
    dislikes: ['seed-user-noah'],
    comments: [
      {
        id: 'seed-c-03-1',
        authorUid: 'seed-user-aria',
        text: 'Putting ThrottlerGuard before FirebaseAuthGuard via APP_GUARD + useExisting is such a clean pattern too.',
        minutesAfterPost: 40,
      },
    ],
  },
  {
    id: 'seed-post-04',
    authorUid: 'seed-user-aria',
    title: 'Just shipped threaded comments and optimistic reactions!',
    text: 'Quick status update: posts, reactions, and nested comment replies are all live in the local emulator. Try switching between Trending and Latest at the top of the feed to see the hotScore ranking in action.',
    hoursAgo: 0.25,
    likes: ['seed-user-maya'],
    dislikes: [],
    comments: [],
  },
  {
    id: 'seed-post-05',
    authorUid: 'seed-user-noah',
    title: 'Why long posts should clamp in the feed with a Read More toggle',
    text: 'A microblogging feed loses its rhythm if a single 1,500-character essay pushes every other author off the viewport.\n\nClamping cards to 2 lines for the title and 4 lines for the body keeps the feed scannable on both desktop and mobile. Using ResizeObserver to compare scrollHeight against clientHeight means the Read more button only appears when a post is genuinely truncated — never on short two-line updates.\n\nClicking Read more expands the card inline without losing your scroll position, and clicking the post opens the dedicated detail page with full text and threaded discussion. Small details like this separate a demo from a product people enjoy reading every day.',
    hoursAgo: 10,
    likes: ['seed-user-liam', 'seed-user-sofia'],
    dislikes: [],
    comments: [
      {
        id: 'seed-c-05-1',
        authorUid: 'seed-user-liam',
        text: 'Keeping the Read more button outside the <Link> wrapper also avoids invalid nested interactive elements.',
        minutesAfterPost: 22,
      },
    ],
  },
  {
    id: 'seed-post-06',
    authorUid: 'seed-user-maya',
    title: 'Batch author hydration with firestore.getAll()',
    text: 'Instead of fanning out displayName and avatar changes to thousands of historical post documents whenever a user edits their profile, collect the unique authorIds on the current page and fetch them in one firestore.getAll(...refs) RPC. Zero stale avatars, zero fan-out write amplification.',
    hoursAgo: 18,
    likes: ['seed-user-sofia', 'seed-user-aria'],
    dislikes: [],
    comments: [],
  },
  {
    id: 'seed-post-07',
    authorUid: 'seed-user-liam',
    title:
      'Unpopular opinion: schema validation belongs on both client and server',
    text: 'Sharing the exact same constraints via Zod in react-hook-form on the client and NestJS StandardSchemaValidationPipe on the server gives instant accessible inline errors while still keeping the API strictly defensive.',
    hoursAgo: 26,
    likes: ['seed-user-maya', 'seed-user-sofia'],
    dislikes: ['seed-user-noah'],
    comments: [],
  },
  {
    id: 'seed-post-08',
    authorUid: 'seed-user-sofia',
    title: 'Firebase Emulator Suite tip for clean CI runs',
    text: 'Always invoke the CLI as npx -y firebase-tools@latest emulators:exec so you never accidentally resolve the firebase JS client SDK package, and remember that demo-* project IDs run completely offline without needing firebase login.',
    hoursAgo: 34,
    likes: ['seed-user-aria'],
    dislikes: [],
    comments: [],
  },
  {
    id: 'seed-post-09',
    authorUid: 'seed-user-aria',
    title: 'Weekend coffee dial-in log',
    text: '18g washed Ethiopian beans, 93C water, 38g yield in 29 seconds. Bright bergamot upfront with a surprisingly syrupy finish.',
    hoursAgo: 46,
    likes: ['seed-user-noah', 'seed-user-liam'],
    dislikes: [],
    comments: [
      {
        id: 'seed-c-09-1',
        authorUid: 'seed-user-noah',
        text: 'Washed Ethiopian is unbeatable for morning coding sessions.',
        minutesAfterPost: 60,
      },
    ],
  },
  {
    id: 'seed-post-10',
    authorUid: 'seed-user-noah',
    title: 'Keeping backend and frontend as independent services',
    text: 'Skipping a monorepo workspace for a two-service Firebase app keeps lockfiles, ESLint configs, TypeScript targets, and CI/CD pipelines completely decoupled. Each service builds and deploys on its own cadence.',
    hoursAgo: 58,
    likes: ['seed-user-sofia'],
    dislikes: [],
    comments: [],
  },
  {
    id: 'seed-post-11',
    authorUid: 'seed-user-maya',
    title: 'Cursor pagination vs offset pagination in Firestore',
    text: 'Offset pagination gets slower and more expensive as page depth grows because Firestore still charges reads for skipped documents. Encoding { sortValue, id } as an opaque base64url cursor with startAfter() keeps every page O(limit) with zero skipped or duplicated items.',
    hoursAgo: 70,
    likes: ['seed-user-liam', 'seed-user-sofia', 'seed-user-aria'],
    dislikes: [],
    comments: [],
  },
  {
    id: 'seed-post-12',
    authorUid: 'seed-user-liam',
    title: 'Hello Chirp!',
    text: 'First post on the platform. Excited to see what everyone builds here.',
    hoursAgo: 84,
    likes: ['seed-user-maya'],
    dislikes: [],
    comments: [],
  },
];

function assertEmulatorSafety(): {
  projectId: string;
  authHost: string;
  firestoreHost: string;
} {
  const projectId = process.env.GCLOUD_PROJECT || DEFAULT_PROJECT_ID;
  const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST || DEFAULT_AUTH_HOST;
  const firestoreHost =
    process.env.FIRESTORE_EMULATOR_HOST || DEFAULT_FIRESTORE_HOST;

  if (!projectId.startsWith('demo-')) {
    throw new Error(
      `Refusing to seed non-demo project "${projectId}". Set GCLOUD_PROJECT=demo-... to seed local emulators.`,
    );
  }

  const isLocalHost = (host: string) =>
    host.startsWith('127.0.0.1:') || host.startsWith('localhost:');

  if (!isLocalHost(authHost) || !isLocalHost(firestoreHost)) {
    throw new Error(
      `Refusing to seed non-local hosts (auth=${authHost}, firestore=${firestoreHost}).`,
    );
  }

  process.env.GCLOUD_PROJECT = projectId;
  process.env.FIREBASE_AUTH_EMULATOR_HOST = authHost;
  process.env.FIRESTORE_EMULATOR_HOST = firestoreHost;

  return { projectId, authHost, firestoreHost };
}

async function main(): Promise<void> {
  const reset = process.argv.includes('--reset');
  const { projectId, authHost, firestoreHost } = assertEmulatorSafety();

  const app =
    getApps().length > 0 ? getApps()[0] : initializeApp({ projectId });
  const auth = getAuth(app);
  const db = getFirestore(app);

  console.log(
    `Seeding local Firebase Emulators (project=${projectId}, auth=${authHost}, firestore=${firestoreHost}, reset=${String(reset)})...`,
  );

  if (reset) {
    for (const post of SEED_POSTS) {
      await db.recursiveDelete(db.collection('posts').doc(post.id));
    }
    for (const user of SEED_USERS) {
      await db.collection('users').doc(user.uid).delete();
      try {
        await auth.deleteUser(user.uid);
      } catch {
        // User did not exist yet
      }
    }
    console.log('Cleared previous seed data.');
  }

  const nowMs = Date.now();

  // 1. Seed Auth users + Firestore user profiles
  for (const user of SEED_USERS) {
    const displayName = `${user.firstName} ${user.lastName}`.trim();
    const createdAtTs = Timestamp.fromMillis(
      nowMs - user.joinedDaysAgo * 24 * 60 * 60 * 1000,
    );

    try {
      await auth.getUser(user.uid);
      await auth.updateUser(user.uid, {
        email: user.email,
        password: SEED_PASSWORD,
        emailVerified: true,
        displayName,
      });
    } catch {
      await auth.createUser({
        uid: user.uid,
        email: user.email,
        password: SEED_PASSWORD,
        emailVerified: true,
        displayName,
      });
    }

    await db.collection('users').doc(user.uid).set({
      uid: user.uid,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      displayName,
      bio: user.bio,
      photoURL: null,
      photoStoragePath: null,
      createdAt: createdAtTs,
      updatedAt: createdAtTs,
    });
  }

  // 2. Seed posts, reactions, and comments/replies with exact counters and hotScore
  let totalReactions = 0;
  let totalComments = 0;

  for (const post of SEED_POSTS) {
    const postRef = db.collection('posts').doc(post.id);
    // Clean existing subcollections for deterministic re-runs
    await db.recursiveDelete(postRef);

    const createdAtMs = Math.round(nowMs - post.hoursAgo * 60 * 60 * 1000);
    const createdAtTs = Timestamp.fromMillis(createdAtMs);

    // Count non-deleted comments + replies for exact commentsCount
    let activeCommentsCount = 0;
    for (const comment of post.comments) {
      if (!comment.isDeleted) {
        activeCommentsCount += 1;
      }
      activeCommentsCount += comment.replies?.length ?? 0;
    }

    const likesCount = post.likes.length;
    const dislikesCount = post.dislikes.length;
    const hotScore = computeHotScore({
      likesCount,
      commentsCount: activeCommentsCount,
      dislikesCount,
      createdAtMs,
    });

    await postRef.set({
      authorId: post.authorUid,
      title: post.title,
      text: post.text,
      photoURL: null,
      photoStoragePath: null,
      likesCount,
      dislikesCount,
      commentsCount: activeCommentsCount,
      hotScore,
      searchTokens: buildSearchTokens(post.title, post.text),
      createdAt: createdAtTs,
      updatedAt: createdAtTs,
    });

    for (const uid of post.likes) {
      await postRef.collection('reactions').doc(uid).set({
        type: 'like',
        userId: uid,
        createdAt: createdAtTs,
        updatedAt: createdAtTs,
      });
      totalReactions += 1;
    }

    for (const uid of post.dislikes) {
      await postRef.collection('reactions').doc(uid).set({
        type: 'dislike',
        userId: uid,
        createdAt: createdAtTs,
        updatedAt: createdAtTs,
      });
      totalReactions += 1;
    }

    for (const comment of post.comments) {
      const commentTs = Timestamp.fromMillis(
        createdAtMs + comment.minutesAfterPost * 60 * 1000,
      );
      const replies = comment.replies ?? [];

      await postRef
        .collection('comments')
        .doc(comment.id)
        .set({
          postId: post.id,
          authorId: comment.authorUid,
          text: comment.isDeleted ? '[deleted]' : comment.text,
          parentCommentId: null,
          repliesCount: replies.length,
          isEdited: Boolean(comment.isEdited),
          isDeleted: Boolean(comment.isDeleted),
          createdAt: commentTs,
          updatedAt: commentTs,
        });
      totalComments += 1;

      for (const reply of replies) {
        const replyTs = Timestamp.fromMillis(
          createdAtMs + reply.minutesAfterPost * 60 * 1000,
        );
        await postRef
          .collection('comments')
          .doc(reply.id)
          .set({
            postId: post.id,
            authorId: reply.authorUid,
            text: reply.text,
            parentCommentId: comment.id,
            repliesCount: 0,
            isEdited: Boolean(reply.isEdited),
            isDeleted: false,
            createdAt: replyTs,
            updatedAt: replyTs,
          });
        totalComments += 1;
      }
    }
  }

  console.log(
    `Seeded ${SEED_USERS.length} users, ${SEED_POSTS.length} posts, ${totalReactions} reactions, and ${totalComments} comments/replies.`,
  );
  console.log('Test accounts (all verified, password: Password123!):');
  for (const user of SEED_USERS) {
    console.log(`  - ${user.email} (${user.firstName} ${user.lastName})`);
  }
}

main().catch((err: unknown) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
