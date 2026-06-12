export type Language = 'ar' | 'en';

export interface Exam {
  id: string;
  title: string;
  lesson: string; // Holds JSON.stringify(CVData)
  subject: string; // Selected Resume Language ('ar' or 'en')
  grade: string; // Educational Level / degree
  created_at: string;
  questions?: any[];
  style?: string;
  teacherName?: string; // Full Name
  schoolName?: string;  // School / University
  stateName?: string;   // Address / Location
  examTime?: string;    // Phone
  customInstructions?: string; // Email
  mode?: string;
  questionsPerPage?: number;
  isTestMode?: boolean;
}

export interface User {
  id: string;
  name: string;
  email: string;
  tokens: number; // Represents available credits
  isSubscribed: boolean;
  subscriptionDate?: string;
  daily_generation_count: number;
  limit_reached_at?: string | null;
  schedule?: any[];
}

export interface ResearchItem {
  id: string;
  title: string;
  query: string;
  results: any[];
  created_at: string;
}

export interface CVData {
  fullName: string;
  phone: string;
  email: string;
  address: string;
  objective: string;
  education: string;
  school: string;
  skills: string[];
  languages: string[];
  courses: string[];
  experience: string;
  hobbies: string[];
  photo?: string; // Optional base64 profile image
}
