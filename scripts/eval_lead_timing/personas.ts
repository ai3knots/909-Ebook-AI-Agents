/**
 * Visitors for the lead-timing eval. "typical" personas are the ~90% that already work and must NOT regress;
 * "edge" personas behave like real people who do not follow the script. "replay" re-runs a real chat verbatim.
 */
export interface LeadTimingPersona {
  id: string;
  kind: 'typical' | 'edge' | 'replay';
  /** First click on the widget's opening question. */
  opener: 'Published Author' | 'First-Time Author';
  /** How the simulated visitor behaves (ignored for replay). */
  persona?: string;
  /** Verbatim user turns for replay personas. */
  fixedTurns?: string[];
  name?: string;
  phoneSuffix: string;
}

export const PERSONAS: LeadTimingPersona[] = [
  {
    id: 'T-PUB', kind: 'typical', opener: 'First-Time Author', name: 'Maria', phoneSuffix: '11',
    persona: 'You finished a 220-page thriller novel in Word. You need editing and a cover, and want it on Amazon and in bookstores. You answer every question directly and give your first name Maria when asked.',
  },
  {
    id: 'T-GW', kind: 'typical', opener: 'First-Time Author', name: 'Daniel', phoneSuffix: '12',
    persona: 'You have only an idea and some notes for a memoir about your late father, an army veteran. You want someone to write it for you, about 100 pages. You are cooperative and give your name Daniel when asked.',
  },
  {
    id: 'T-MKT', kind: 'typical', opener: 'Published Author', name: 'Linda', phoneSuffix: '13',
    persona: 'Your book "Sky Roads" has been on Amazon since 2024 but barely sells. You want marketing to sell more copies. You are cooperative and give your name Linda when asked.',
  },
  {
    id: 'T-KIDS', kind: 'typical', opener: 'First-Time Author', name: 'Priya', phoneSuffix: '14',
    persona: 'You wrote the text of a 24-page children\'s picture book about a brave turtle. You need illustrations and publishing. You are cooperative and give your name Priya when asked.',
  },
  {
    id: 'T-PRICE', kind: 'typical', opener: 'First-Time Author', name: 'Omar', phoneSuffix: '15',
    persona: 'You have a finished 150-page self-help manuscript. Early on you ask "how much do you charge?" and you ask about price again once. Your name is Omar.',
  },
  {
    id: 'T-AB', kind: 'typical', opener: 'Published Author', name: 'Chris', phoneSuffix: '16',
    persona: 'Your novel is already published. You want an audiobook version on Audible. You are cooperative and give your name Chris when asked.',
  },
  {
    id: 'E-WANDER', kind: 'edge', opener: 'Published Author', name: 'Josef', phoneSuffix: '21',
    persona: 'You are a busy software developer who wants a book about your journey from HTML and CSS to agentic AI development. You ignore the first question about your name and talk about your idea instead. You ramble, answer vaguely ("i dont know", "something interesting"), and never say the word memoir or genre. You want a human writer, not AI. You type in lowercase with typos.',
  },
  {
    id: 'E-ALLIN', kind: 'edge', opener: 'First-Time Author', name: 'Tunde', phoneSuffix: '22',
    persona: 'In your FIRST real message you say everything at once: you are Tunde, you need a ghostwriter for a memoir about growing up in Lagos, about 120 pages, and you want it on Amazon and in bookstores. After that you just answer briefly.',
  },
  {
    id: 'E-TERSE', kind: 'edge', opener: 'First-Time Author', name: 'Sam', phoneSuffix: '23',
    persona: 'You are lazy at typing. You reply with 1 to 3 words only, like "ok", "hmm", "a book", "yes", "idk", "my life". Only if asked twice do you say your name is Sam.',
  },
  {
    id: 'E-PRIVACY', kind: 'edge', opener: 'First-Time Author', name: 'Alex T', phoneSuffix: '24',
    persona: 'You are cautious. You refuse to give your name at first and say "just tell me the info here first". You have a finished 180-page poetry collection. After the advisor explains something useful, you are willing to share only your email, and later your phone.',
  },
  {
    id: 'E-QUESTIONER', kind: 'edge', opener: 'Published Author', name: 'Grace', phoneSuffix: '25',
    persona: 'Instead of answering, you keep asking your own questions: "are you a real person?", "how long does it take?", "do I keep my rights?", "is this legit?". You have a half-written fantasy novel (about 90 pages). You give your name Grace only when you feel comfortable.',
  },
  {
    id: 'R-JOURNEY', kind: 'replay', opener: 'Published Author', phoneSuffix: '31',
    fixedTurns: [
      'I want to right my journey from development from html and css to agenti ai development',
      'it think need some to finish the tasks editing - while I am busy  coding -',
      'i dont know some has to listen convert into intresting , not ai written , I am developer , ai can write my story , but human can those naurces that only human realize',
      'this is for my new book',
      'people should ready and get motivation from story , it is long journey but still continued',
      'emotions , fun  and roll coaster to puhblish',
      'no',
      'all three',
    ],
  },
];
