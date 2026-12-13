/**
 * Global KnowEdge Curated MCQ Bank
 * Available across all companies and jobs for recruiter Technical MCQ pools.
 */

const GLOBAL_MCQ_BANK = [
  // JavaScript
  {
    id: 'js-1',
    category: 'JavaScript',
    prompt: 'Which method converts a JSON string into a JavaScript object?',
    options: ['JSON.stringify()', 'JSON.parse()', 'Object.assign()', 'JSON.decode()'],
    correctOptionIndex: 1
  },
  {
    id: 'js-2',
    category: 'JavaScript',
    prompt: 'What is the output of typeof null in JavaScript?',
    options: ['"null"', '"undefined"', '"object"', '"number"'],
    correctOptionIndex: 2
  },
  {
    id: 'js-3',
    category: 'JavaScript',
    prompt: 'Which queue has higher priority in the JavaScript Event Loop?',
    options: ['Macrotask queue (setTimeout)', 'Microtask queue (Promise.then)', 'I/O callback queue', 'Animation frame queue'],
    correctOptionIndex: 1
  },
  {
    id: 'js-4',
    category: 'JavaScript',
    prompt: 'What does the "===" operator check in JavaScript?',
    options: ['Value equality only', 'Reference equality only', 'Both value and type without coercion', 'Type equality only'],
    correctOptionIndex: 2
  },
  {
    id: 'js-5',
    category: 'JavaScript',
    prompt: 'Which array method returns a new array containing only elements that pass a test function?',
    options: ['map()', 'forEach()', 'filter()', 'reduce()'],
    correctOptionIndex: 2
  },

  // React
  {
    id: 'react-1',
    category: 'React',
    prompt: 'Which React hook is used to perform side effects such as API fetching after render?',
    options: ['useState', 'useEffect', 'useMemo', 'useRef'],
    correctOptionIndex: 1
  },
  {
    id: 'react-2',
    category: 'React',
    prompt: 'Why should each item in a React list have a unique "key" prop?',
    options: ['To apply CSS styles', 'To help React identify changed, added, or removed items', 'To enable state hooks inside loops', 'To bind event listeners automatically'],
    correctOptionIndex: 1
  },
  {
    id: 'react-3',
    category: 'React',
    prompt: 'Which hook returns a mutable ref object whose .current property persists across renders without triggering re-renders?',
    options: ['useRef', 'useState', 'useCallback', 'useReducer'],
    correctOptionIndex: 0
  },
  {
    id: 'react-4',
    category: 'React',
    prompt: 'How does data primarily flow between parent and child components in React?',
    options: ['Two-way automatic binding', 'Unidirectional (top-down via props)', 'Bottom-up only', 'Through global DOM attributes'],
    correctOptionIndex: 1
  },

  // Node.js & Express
  {
    id: 'node-1',
    category: 'Node.js',
    prompt: 'Which HTTP status code represents "401 Unauthorized" (missing or invalid authentication)?',
    options: ['400', '401', '403', '404'],
    correctOptionIndex: 1
  },
  {
    id: 'node-2',
    category: 'Node.js',
    prompt: 'In Express.js, what function passes control from one middleware to the next middleware or route handler?',
    options: ['continue()', 'forward()', 'next()', 'proceed()'],
    correctOptionIndex: 2
  },
  {
    id: 'node-3',
    category: 'Node.js',
    prompt: 'Which HTTP method is typically used for a partial resource update in REST APIs?',
    options: ['GET', 'POST', 'PATCH', 'DELETE'],
    correctOptionIndex: 2
  },
  {
    id: 'node-4',
    category: 'Node.js',
    prompt: 'Which JavaScript engine powers Node.js?',
    options: ['SpiderMonkey', 'V8', 'JavaScriptCore', 'Chakra'],
    correctOptionIndex: 1
  },
  {
    id: 'node-5',
    category: 'Node.js',
    prompt: 'Which HTTP status code indicates a resource conflict (e.g. duplicate email on registration)?',
    options: ['404', '409', '422', '503'],
    correctOptionIndex: 1
  },

  // Databases
  {
    id: 'db-1',
    category: 'Databases',
    prompt: 'In MongoDB, which Mongoose method resolves referenced ObjectIds from another collection?',
    options: ['join()', 'populate()', 'merge()', 'lookupKey()'],
    correctOptionIndex: 1
  },
  {
    id: 'db-2',
    category: 'Databases',
    prompt: 'Which SQL clause is used to filter groups created by GROUP BY?',
    options: ['WHERE', 'HAVING', 'ORDER BY', 'DISTINCT'],
    correctOptionIndex: 1
  },
  {
    id: 'db-3',
    category: 'Databases',
    prompt: 'What does an index on a database collection/table primarily improve?',
    options: ['Read/query lookup speed', 'Disk storage compression', 'Network bandwidth', 'Password encryption'],
    correctOptionIndex: 0
  },
  {
    id: 'db-4',
    category: 'Databases',
    prompt: 'In ACID database transactions, what does the "I" stand for?',
    options: ['Integrity', 'Indexing', 'Isolation', 'Immutability'],
    correctOptionIndex: 2
  },

  // DSA & Algorithms
  {
    id: 'dsa-1',
    category: 'DSA',
    prompt: 'What is the worst-case time complexity of Binary Search on a sorted array of n elements?',
    options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'],
    correctOptionIndex: 1
  },
  {
    id: 'dsa-2',
    category: 'DSA',
    prompt: 'Which data structure follows LIFO (Last-In, First-Out) order?',
    options: ['Queue', 'Stack', 'Heap', 'Hash Table'],
    correctOptionIndex: 1
  },
  {
    id: 'dsa-3',
    category: 'DSA',
    prompt: 'Which graph traversal algorithm uses a Queue to visit nodes level by level?',
    options: ['Depth-First Search (DFS)', 'Breadth-First Search (BFS)', 'Dijkstra with Stack', 'Kruskal'],
    correctOptionIndex: 1
  },
  {
    id: 'dsa-4',
    category: 'DSA',
    prompt: 'What is the average-case time complexity for lookup in a Hash Map?',
    options: ['O(1)', 'O(log n)', 'O(n)', 'O(n^2)'],
    correctOptionIndex: 0
  },
  {
    id: 'dsa-5',
    category: 'DSA',
    prompt: 'Which sorting algorithm has guaranteed O(n log n) worst-case time complexity?',
    options: ['Bubble Sort', 'Insertion Sort', 'Merge Sort', 'Selection Sort'],
    correctOptionIndex: 2
  },

  // CS Fundamentals
  {
    id: 'cs-1',
    category: 'CS Fundamentals',
    prompt: 'Which OOP principle allows a subclass to provide a specific implementation of a parent method?',
    options: ['Encapsulation', 'Polymorphism (Method Overriding)', 'Abstraction', 'Composition'],
    correctOptionIndex: 1
  },
  {
    id: 'cs-2',
    category: 'CS Fundamentals',
    prompt: 'Which protocol operates at port 443 by default for encrypted web traffic?',
    options: ['HTTP', 'FTP', 'HTTPS', 'SMTP'],
    correctOptionIndex: 2
  },
  {
    id: 'cs-3',
    category: 'CS Fundamentals',
    prompt: 'What is a Deadlock in Operating Systems?',
    options: ['CPU running at 100% usage', 'Two or more processes waiting indefinitely for resources held by each other', 'Memory cache miss', 'Disk fragmentation'],
    correctOptionIndex: 1
  },
  {
    id: 'cs-4',
    category: 'CS Fundamentals',
    prompt: 'Which transport protocol is connectionless and faster without guaranteed delivery?',
    options: ['TCP', 'UDP', 'TLS', 'SSH'],
    correctOptionIndex: 1
  },

  // Python & APIs
  {
    id: 'py-1',
    category: 'Python',
    prompt: 'Which Python data type is immutable?',
    options: ['list', 'dict', 'set', 'tuple'],
    correctOptionIndex: 3
  },
  {
    id: 'py-2',
    category: 'Python',
    prompt: 'In FastAPI, which library is used for automatic request validation and data schemas?',
    options: ['SQLAlchemy', 'Pydantic', 'Pandas', 'Flask-WTF'],
    correctOptionIndex: 1
  },
  {
    id: 'py-3',
    category: 'Python',
    prompt: 'What is the output of len({1, 2, 2, 3}) in Python?',
    options: ['4', '3', '2', 'Error'],
    correctOptionIndex: 1
  },
  {
    id: 'py-4',
    category: 'Python',
    prompt: 'Which keyword defines a generator function that yields items lazily in Python?',
    options: ['return', 'async', 'yield', 'lambda'],
    correctOptionIndex: 2
  },

  // Aptitude & Logic
  {
    id: 'apt-1',
    category: 'Aptitude',
    prompt: 'A microservice handles 120 requests per minute. How many requests does it handle in 25 seconds?',
    options: ['40', '45', '50', '60'],
    correctOptionIndex: 2
  },
  {
    id: 'apt-2',
    category: 'Aptitude',
    prompt: 'If 6 developers complete a sprint module in 8 days, how many days will 4 developers take at the same rate?',
    options: ['10 days', '12 days', '14 days', '16 days'],
    correctOptionIndex: 1
  },
  {
    id: 'apt-3',
    category: 'Aptitude',
    prompt: 'Find the next number in the sequence: 2, 6, 12, 20, 30, ?',
    options: ['38', '40', '42', '44'],
    correctOptionIndex: 2
  },
  {
    id: 'apt-4',
    category: 'Aptitude',
    prompt: 'Server uptime improved from 80% to 96%. What is the percentage-point increase in uptime?',
    options: ['12%', '16%', '20%', '24%'],
    correctOptionIndex: 1
  }
];

const getGlobalMcqBank = (category = '') => {
  const categories = [...new Set(GLOBAL_MCQ_BANK.map((q) => q.category))];
  const filtered = category
    ? GLOBAL_MCQ_BANK.filter((q) => q.category.toLowerCase() === String(category).trim().toLowerCase())
    : GLOBAL_MCQ_BANK;
  return { categories, questions: filtered };
};

module.exports = { GLOBAL_MCQ_BANK, getGlobalMcqBank };
