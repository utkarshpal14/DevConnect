/**
 * Global KnowEdge Curated Mock Technical Interview Question Bank
 * Available across all companies and jobs for recruiter AI Mock Technical Interview pools.
 */

const GLOBAL_INTERVIEW_BANK = [
  // JavaScript
  {
    id: 'int-js-1',
    category: 'JavaScript',
    prompt: 'Explain how the JavaScript Event Loop works, including the call stack, microtask queue, and macrotask queue.',
    expectedKeywords: ['call stack', 'microtask', 'macrotask', 'promise', 'settimeout', 'async', 'non-blocking', 'queue'],
    referenceAnswer: 'JavaScript executes synchronous code on the call stack. Asynchronous callbacks are placed into task queues: Promises and queueMicrotask go to the microtask queue, while setTimeout and I/O callbacks go to the macrotask queue. After the call stack clears, the event loop drains all microtasks before running the next macrotask.'
  },
  {
    id: 'int-js-2',
    category: 'JavaScript',
    prompt: 'What is a closure in JavaScript, and give a practical use case where you would use one?',
    expectedKeywords: ['closure', 'lexical', 'scope', 'outer function', 'inner function', 'state', 'encapsulation', 'private'],
    referenceAnswer: 'A closure is formed when an inner function retains access to variables from its outer lexical scope even after the outer function has returned. Practical uses include private state encapsulation, memoization, debouncing, and factory functions.'
  },
  {
    id: 'int-js-3',
    category: 'JavaScript',
    prompt: 'Compare var, let, and const in terms of scope, hoisting, and reassignment.',
    expectedKeywords: ['function scope', 'block scope', 'hoisting', 'temporal dead zone', 'reassignment', 'undefined'],
    referenceAnswer: 'var is function-scoped and hoisted with undefined. let and const are block-scoped and hoisted into the temporal dead zone until initialization. let allows reassignment while const prevents binding reassignment.'
  },

  // React
  {
    id: 'int-react-1',
    category: 'React',
    prompt: 'How does React reconciliation work with the Virtual DOM, and why are keys important in lists?',
    expectedKeywords: ['virtual dom', 'diffing', 'reconciliation', 'key', 'unique', 're-render', 'state', 'performance'],
    referenceAnswer: 'React compares the new Virtual DOM tree with the previous one using a diffing algorithm during reconciliation and updates only changed real DOM nodes. Unique stable keys help React track list items across renders without losing component state or doing unnecessary DOM mutations.'
  },
  {
    id: 'int-react-2',
    category: 'React',
    prompt: 'When would you use useMemo and useCallback, and what are the tradeoffs of overusing them?',
    expectedKeywords: ['memoize', 'usememo', 'usecallback', 'reference', 're-render', 'dependency array', 'overhead', 'child'],
    referenceAnswer: 'useMemo caches computed values and useCallback caches function references between renders based on a dependency array, useful when passing callbacks to memoized children or avoiding expensive recalculations. Overusing them adds memory and comparison overhead.'
  },

  // Node.js & Backend
  {
    id: 'int-node-1',
    category: 'Node.js',
    prompt: 'How would you design authentication and authorization in an Express REST API using JWTs?',
    expectedKeywords: ['jwt', 'middleware', 'token', 'header', 'hash', 'bcrypt', 'role', 'expiration', '401', '403'],
    referenceAnswer: 'Hash passwords with bcrypt, verify credentials on login, and issue a signed JWT with expiration. Protect routes using authentication middleware that verifies the Authorization Bearer token (returning 401 if invalid) and role-based authorization middleware (returning 403 if forbidden).'
  },
  {
    id: 'int-node-2',
    category: 'Node.js',
    prompt: 'What is middleware in Express.js, and how does error-handling middleware differ from regular middleware?',
    expectedKeywords: ['middleware', 'req', 'res', 'next', 'pipeline', 'four arguments', 'err', 'error'],
    referenceAnswer: 'Middleware functions have access to req, res, and next to run logic, modify requests/responses, or short-circuit the pipeline. Error-handling middleware takes four parameters (err, req, res, next) and catches errors passed to next(err).'
  },

  // Databases
  {
    id: 'int-db-1',
    category: 'Databases',
    prompt: 'How do database indexes improve query performance, and what are the tradeoffs of adding too many indexes?',
    expectedKeywords: ['index', 'b-tree', 'lookup', 'scan', 'write', 'insert', 'update', 'storage', 'read'],
    referenceAnswer: 'Indexes (typically B-tree structures) allow the database to locate matching rows without a full collection or table scan, speeding up reads. However, too many indexes slow down writes (inserts, updates, deletes) and consume extra storage.'
  },
  {
    id: 'int-db-2',
    category: 'Databases',
    prompt: 'When would you choose a relational SQL database over a NoSQL document database like MongoDB?',
    expectedKeywords: ['sql', 'nosql', 'schema', 'acid', 'transactions', 'joins', 'relations', 'scalability', 'flexible'],
    referenceAnswer: 'Choose SQL when data is highly relational, requires complex joins, strict schemas, and strong ACID transactions. Choose NoSQL like MongoDB for flexible or evolving schemas, hierarchical documents, and horizontal scaling.'
  },

  // System Design & Architecture
  {
    id: 'int-sys-1',
    category: 'System Design',
    prompt: 'How would you design a rate limiter for a public API to prevent abuse?',
    expectedKeywords: ['rate limit', 'redis', 'token bucket', 'sliding window', '429', 'ip', 'user', 'distributed', 'ttl'],
    referenceAnswer: 'Track request counts per user or IP in a fast shared store like Redis using algorithms such as Token Bucket or Sliding Window with TTL expiration. Return HTTP 429 Too Many Requests when the threshold is exceeded.'
  },
  {
    id: 'int-sys-2',
    category: 'System Design',
    prompt: 'How do caching strategies like Cache-Aside work, and how do you handle cache invalidation?',
    expectedKeywords: ['cache', 'redis', 'cache-aside', 'miss', 'hit', 'ttl', 'invalidation', 'stale', 'database'],
    referenceAnswer: 'In Cache-Aside, the app checks the cache first; on a cache miss it queries the database, stores the result in cache with a TTL, and returns it. Invalidation is handled by deleting or updating cache keys on writes combined with TTLs to prevent stale data.'
  },

  // DSA & Problem Solving
  {
    id: 'int-dsa-1',
    category: 'DSA',
    prompt: 'Explain the time and space complexity tradeoffs between using a Hash Map versus sorting an array to solve Two Sum.',
    expectedKeywords: ['hash map', 'o(n)', 'o(n log n)', 'sorting', 'two pointers', 'space complexity', 'time complexity', 'lookup'],
    referenceAnswer: 'A Hash Map solves Two Sum in O(n) time with O(n) extra space via O(1) average complement lookups. Sorting with two pointers takes O(n log n) time and O(1) or O(log n) extra space.'
  },
  {
    id: 'int-dsa-2',
    category: 'DSA',
    prompt: 'Compare Breadth-First Search (BFS) and Depth-First Search (DFS) and when you would use each.',
    expectedKeywords: ['bfs', 'dfs', 'queue', 'stack', 'recursion', 'shortest path', 'level', 'backtracking', 'graph'],
    referenceAnswer: 'BFS uses a queue to explore level by level and finds the shortest path in unweighted graphs. DFS uses a stack or recursion to explore deep paths first, ideal for cycle detection, topological sort, and backtracking.'
  },

  // Soft Skills & Behavioral
  {
    id: 'int-soft-1',
    category: 'Soft Skills',
    prompt: 'Tell me about yourself, your background, and what motivates you in your career.',
    expectedKeywords: ['background', 'experience', 'project', 'skills', 'passionate', 'goal', 'team', 'learn'],
    referenceAnswer: 'I am a software developer with hands-on experience building full-stack projects. I enjoy solving real-world problems, collaborating with teams, and continuously learning new technologies to deliver impactful products.'
  },
  {
    id: 'int-soft-2',
    category: 'Soft Skills',
    prompt: 'Describe a challenging situation or disagreement you faced in a team and how you resolved it.',
    expectedKeywords: ['team', 'communication', 'listen', 'compromise', 'solution', 'collaborate', 'outcome', 'feedback'],
    referenceAnswer: 'When our team disagreed on an approach, I listened to everyone’s perspective, compared tradeoffs objectively, and proposed a compromise we could test quickly, which kept the project on schedule and strengthened collaboration.'
  },
  {
    id: 'int-soft-3',
    category: 'Soft Skills',
    prompt: 'Tell me about a time you had to learn a new technology or skill quickly under a tight deadline.',
    expectedKeywords: ['deadline', 'learn', 'documentation', 'practice', 'built', 'adapted', 'delivered', 'result'],
    referenceAnswer: 'Under a tight deadline, I broke down the core concepts, followed official documentation and small prototypes, asked targeted questions, and successfully delivered the feature on time.'
  },
  {
    id: 'int-soft-4',
    category: 'Soft Skills',
    prompt: 'What is your greatest strength, and what is one area you are actively working to improve?',
    expectedKeywords: ['strength', 'improve', 'feedback', 'growth', 'practice', 'consistent', 'example', 'ownership'],
    referenceAnswer: 'My strength is taking ownership and breaking complex problems into clear steps. I am actively improving my public speaking and time estimation by practicing structured updates and tracking task estimates.'
  },
  {
    id: 'int-soft-5',
    category: 'Soft Skills',
    prompt: 'Why are you interested in this role, and how do your skills align with what our team is building?',
    expectedKeywords: ['role', 'company', 'skills', 'contribute', 'impact', 'excited', 'align', 'growth'],
    referenceAnswer: 'I am excited about this role because it aligns with my technical background and lets me contribute to meaningful products while growing alongside an experienced engineering team.'
  }
];

const getGlobalInterviewBank = (category = '') => {
  const categories = [...new Set(GLOBAL_INTERVIEW_BANK.map((q) => q.category))];
  const filtered = category && category !== 'All'
    ? GLOBAL_INTERVIEW_BANK.filter((q) => q.category.toLowerCase() === String(category).toLowerCase())
    : GLOBAL_INTERVIEW_BANK;
  return { categories, questions: filtered };
};

module.exports = { GLOBAL_INTERVIEW_BANK, getGlobalInterviewBank };
