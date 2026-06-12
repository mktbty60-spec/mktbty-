import { useState, useEffect, useRef } from 'react';
import { Language, CVData } from './types';
import { translations } from './i18n';
import ExamTemplate from './components/ExamTemplate';
import { generateContentAIStream, verifyPaymentReceipt } from './geminiService';
import { auth, db } from './firebase';
import { 
  onAuthStateChanged, 
  signInAnonymously, 
  signInWithPopup, 
  GoogleAuthProvider, 
  signOut 
} from 'firebase/auth';
import { 
  collection, 
  doc, 
  getDoc, 
  getDocs, 
  setDoc, 
  deleteDoc, 
  query, 
  where 
} from 'firebase/firestore';
import { 
  User, 
  Image as ImageIcon, 
  FileText, 
  Sparkles, 
  Download, 
  X, 
  Briefcase, 
  GraduationCap, 
  Compass,
  ArrowDown,
  Info
} from 'lucide-react';

interface SavedCVItem {
  id: string;
  name: string;
  timestamp: string;
  cvLang: Language;
  data: CVData;
}

export default function App() {
  const [lang, setLang] = useState<Language>('ar');
  const [cvLang, setCvLang] = useState<Language>('ar');

  // Input states
  const [fullName, setFullName] = useState<string>('');
  const [phone, setPhone] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [address, setAddress] = useState<string>('');
  const [education, setEducation] = useState<string>('');
  const [school, setSchool] = useState<string>('');
  const [targetObjective, setTargetObjective] = useState<string>('');
  const [experience, setExperience] = useState<string>('');
  const [skillsRaw, setSkillsRaw] = useState<string>('');
  const [languagesRaw, setLanguagesRaw] = useState<string>('');
  const [coursesRaw, setCoursesRaw] = useState<string>('');
  const [hobbiesRaw, setHobbiesRaw] = useState<string>('');
  const [photo, setPhoto] = useState<string>(''); // Base64 profile image string

  // Hide CV template unless generated
  const [isGenerated, setIsGenerated] = useState<boolean>(false);
  
  // Profile dropdown menu control
  const [profileOpen, setProfileOpen] = useState<boolean>(false);

  // Active view page tab state ('main' | 'history' | 'recharge' | 'view-cv')
  const [activeTab, setActiveTab] = useState<'main' | 'history' | 'recharge' | 'view-cv'>('main');
  const [selectedHistoryCv, setSelectedHistoryCv] = useState<SavedCVItem | null>(null);
  const [rechargeSuccess, setRechargeSuccess] = useState<boolean>(false);
  const [rechargeInput, setRechargeInput] = useState<string>('');
  const [rechargeReceipt, setRechargeReceipt] = useState<string>('');
  const [rechargeReceiptName, setRechargeReceiptName] = useState<string>('');
  const [rechargeVerifying, setRechargeVerifying] = useState<boolean>(false);
  const [rechargeErrorMsg, setRechargeErrorMsg] = useState<string>('');
  const rechargeFileRef = useRef<HTMLInputElement>(null);
  
  // Sandboxed credit points & histories
  const [tokens, setTokens] = useState<number>(5);
  const [historyList, setHistoryList] = useState<SavedCVItem[]>([]);

  // Status systems
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [toastMsg, setToastMsg] = useState<{ text: string; type: 'success' | 'error' | 'info' } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cvSectionRef = useRef<HTMLDivElement>(null);

  // Onboarding sequentials states
  const [onboardingStep, setOnboardingStep] = useState<number>(() => {
    const completed = localStorage.getItem('onboarding_completed');
    if (completed === 'true') {
      return 4; // Unlocked
    }
    return 0; // Starts with signup (Step 1)
  });
  const [onboardingEmail, setOnboardingEmail] = useState<string>('');
  const [onboardingTxNo, setOnboardingTxNo] = useState<string>('');

  // Firebase state & sync
  const [fbUser, setFbUser] = useState<any>(null);

  const syncTokens = async (newTokensCount: number) => {
    setTokens(newTokensCount);
    localStorage.setItem('cv_tokens', newTokensCount.toString());
    if (auth.currentUser) {
      try {
        const userRef = doc(db, 'users', auth.currentUser.uid);
        await setDoc(userRef, { tokens: newTokensCount }, { merge: true });
      } catch (err) {
        console.error("Failed to sync tokens to Firestore:", err);
      }
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        setFbUser(user);
        // Load data from Firestore
        try {
          const userRef = doc(db, 'users', user.uid);
          const userSnap = await getDoc(userRef);
          let currentTokens = 5;
          
          if (userSnap.exists()) {
            const userData = userSnap.data();
            currentTokens = userData.tokens ?? 5;
            setTokens(currentTokens);
            localStorage.setItem('cv_tokens', currentTokens.toString());
          } else {
            // Check localStorage
            const localTokens = localStorage.getItem('cv_tokens');
            const initialTokens = localTokens ? parseInt(localTokens, 10) : 5;
            await setDoc(userRef, {
              id: user.uid,
              name: user.displayName || user.email?.split('@')[0] || 'Anonymous',
              email: user.email || 'guest@maktabaty.com',
              tokens: initialTokens,
              isSubscribed: false,
              daily_generation_count: 0,
              created_at: new Date().toISOString()
            });
            setTokens(initialTokens);
            currentTokens = initialTokens;
          }

          // Load CVs history
          const q = query(collection(db, 'exams'), where('ownerId', '==', user.uid));
          const querySnapshot = await getDocs(q);
          const loadedHistory: SavedCVItem[] = [];
          querySnapshot.forEach((doc) => {
            const itemData = doc.data();
            let parsedLesson: CVData;
            try {
              parsedLesson = typeof itemData.lesson === 'string' ? JSON.parse(itemData.lesson) : itemData.lesson;
            } catch (err) {
              parsedLesson = {
                fullName: itemData.teacherName || '',
                phone: itemData.examTime || '',
                email: itemData.customInstructions || '',
                address: itemData.stateName || ''
              } as any;
            }
            loadedHistory.push({
              id: itemData.id || doc.id,
              name: itemData.title || '',
              timestamp: itemData.created_at ? new Date(itemData.created_at).toLocaleString('ar', { dateStyle: 'medium' }) : '',
              cvLang: (itemData.subject as Language) || 'ar',
              data: parsedLesson
            });
          });
          setHistoryList(loadedHistory);
          localStorage.setItem('saved_cv_list', JSON.stringify(loadedHistory));
          
          if (user.email) {
            setOnboardingEmail(user.email);
          }
          
          const completed = localStorage.getItem('onboarding_completed');
          if (completed === 'true' || currentTokens > 0) {
            localStorage.setItem('onboarding_completed', 'true');
            setOnboardingStep(4);
          }
        } catch (err) {
          console.error("Firestore Loading user & history error:", err);
        }
      } else {
        setFbUser(null);
      }
    });
    return () => unsubscribe();
  }, []);

  // Synchronize initial settings and load inputs from LocalStorage
  useEffect(() => {
    const savedUiLang = localStorage.getItem('app_ui_lang');
    if (savedUiLang === 'ar' || savedUiLang === 'en') {
      setLang(savedUiLang);
    }
    const savedCvLang = localStorage.getItem('app_cv_lang');
    if (savedCvLang === 'ar' || savedCvLang === 'en') {
      setCvLang(savedCvLang);
    }

    setFullName(localStorage.getItem('cv_fullName') || '');
    setPhone(localStorage.getItem('cv_phone') || '');
    setEmail(localStorage.getItem('cv_email') || '');
    setAddress(localStorage.getItem('cv_address') || '');
    setEducation(localStorage.getItem('cv_education') || '');
    setSchool(localStorage.getItem('cv_school') || '');
    setTargetObjective(localStorage.getItem('cv_objective') || '');
    setExperience(localStorage.getItem('cv_experience') || '');
    setSkillsRaw(localStorage.getItem('cv_skills') || '');
    setLanguagesRaw(localStorage.getItem('cv_languages') || '');
    setCoursesRaw(localStorage.getItem('cv_courses') || '');
    setHobbiesRaw(localStorage.getItem('cv_hobbies') || '');
    setPhoto(localStorage.getItem('cv_photo') || '');

    const isReset = localStorage.getItem('form_reset_performed');
    if (isReset === 'true') {
      setTimeout(() => {
        showToast(
          savedUiLang === 'ar' ? 'تم إعادة تحميل الصفحة بنجاح وتصفير كافة مدخلات اللوحة!' : 'Page reloaded successfully and all form fields cleared!',
          'success'
        );
      }, 300);
      localStorage.removeItem('form_reset_performed');
    }

    // Load sandboxed tokens and history from LocalStorage
    const savedTokens = localStorage.getItem('cv_tokens');
    if (savedTokens !== null) {
      setTokens(parseInt(savedTokens, 10));
    } else {
      setTokens(5);
      localStorage.setItem('cv_tokens', '5');
    }

    const savedHistory = localStorage.getItem('saved_cv_list');
    if (savedHistory) {
      try {
        setHistoryList(JSON.parse(savedHistory));
      } catch (e) {
        console.error("Failed to parse history list", e);
      }
    }

    // Capture auto-print command from query string (critical for sandboxed iframes)
    const params = new URLSearchParams(window.location.search);
    if (params.get('print') === 'true') {
      setIsGenerated(true);
      setTimeout(() => {
        window.print();
        try {
          const newUrl = window.location.protocol + "//" + window.location.host + window.location.pathname;
          window.history.replaceState({ path: newUrl }, '', newUrl);
        } catch (e) {
          console.warn("Could not clean URL from search param", e);
        }
      }, 800);
    }
  }, []);

  // Save changes to localStorage helper
  const handleStateChange = (key: string, val: string, setter: (v: string) => void) => {
    setter(val);
    localStorage.setItem(`cv_${key}`, val);
  };

  const handleCvLangChange = (newLang: Language) => {
    setCvLang(newLang);
    localStorage.setItem('app_cv_lang', newLang);
  };

  const handleUiLangChange = (newLang: Language) => {
    setLang(newLang);
    localStorage.setItem('app_ui_lang', newLang);
  };

  const cleanSplit = (text: string): string[] => {
    if (!text) return [];
    return text.split(/[،,ـ\n]/).map(item => item.trim()).filter(item => item.length > 0);
  };

  // Convert uploaded image to base64
  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 2 * 1024 * 1024) {
        showToast(
          lang === 'ar' ? 'حجم الصورة كبير جداً، يرجى اختيار صورة أقل من 2 ميغابايت.' : 'Photo size too large, select an image under 2MB.',
          'error'
        );
        return;
      }
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64String = reader.result as string;
        setPhoto(base64String);
        localStorage.setItem('cv_photo', base64String);
        showToast(
          lang === 'ar' ? 'تم تحميل صورتك بنجاح وسوف تظهر على السيرة الذاتية.' : 'Profile photo loaded successfully and mapped to the A4 template.',
          'success'
        );
      };
      reader.readAsDataURL(file);
    }
  };

  const removePhoto = () => {
    setPhoto('');
    localStorage.removeItem('cv_photo');
    if (fileInputRef.current) fileInputRef.current.value = '';
    showToast(
      lang === 'ar' ? 'تمت إزالة الصورة بنجاح.' : 'Profile photo removed.',
      'info'
    );
  };

  const handleOpenRecharge = () => {
    setRechargeSuccess(false);
    setRechargeInput('');
    setRechargeReceipt('');
    setRechargeReceiptName('');
    setRechargeVerifying(false);
    setRechargeErrorMsg('');
    setActiveTab('recharge');
    setProfileOpen(false);
  };

  const handleRechargeReceiptUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 4 * 1024 * 1024) {
        showToast(
          lang === 'ar' ? 'حجم الملف كبير جداً، يرجى اختيار صورة أقل من 4 ميغابايت.' : 'File size too large, select an image under 4MB.',
          'error'
        );
        return;
      }
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64String = reader.result as string;
        setRechargeReceipt(base64String);
        setRechargeReceiptName(file.name);
        setRechargeErrorMsg('');
        showToast(
          lang === 'ar' ? 'تم إرفاق إشعار الدفع بنجاح!' : 'Payment receipt attached successfully!',
          'success'
        );
      };
      reader.readAsDataURL(file);
    }
  };

  const handleRechargeVerify = async () => {
    if (!rechargeInput || rechargeInput.length < 4) {
      showToast(
        lang === 'ar' ? 'يرجى إدخال آخر 4 أرقام من رقم العملية للشحن!' : 'Please enter the exact remaining 4 digits of the process transaction.',
        'error'
      );
      return;
    }
    if (!rechargeReceipt) {
      showToast(
        lang === 'ar' ? 'يرجى إرفاق صورة إشعار الدفع!' : 'Please attach the payment receipt image!',
        'error'
      );
      return;
    }

    setRechargeVerifying(true);
    setRechargeErrorMsg('');
    try {
      // 1. Query Firestore transactions collection to ensure it doesn't already exist
      if (auth.currentUser) {
        const txDocRef = doc(db, 'transactions', rechargeInput);
        const txDocSnap = await getDoc(txDocRef);
        if (txDocSnap.exists()) {
          setRechargeErrorMsg(
            lang === 'ar' 
              ? 'فشل التفعيل المالي! رقم العملية هذا مستخدم مسبقاً.' 
              : 'Financial verification failed! This transaction ID has already been verified and used.'
          );
          showToast(
            lang === 'ar' ? 'فشل الاشتراك! رقم العملية هذه مستخدم مسبقاً.' : 'Duplicate transaction code detected.',
            'error'
          );
          setRechargeVerifying(false);
          return;
        }
      }

      // 2. Process image verification on the back-end via Gemini AI
      const response = await verifyPaymentReceipt(rechargeReceipt, rechargeInput);
      if (response.success) {
        const updatedTokens = tokens + 2;
        await syncTokens(updatedTokens);
        
        // 3. Log the verified transaction details into Firestore safety ledger
        if (auth.currentUser) {
          try {
            await setDoc(doc(db, 'transactions', rechargeInput), {
              id: rechargeInput,
              usedBy: auth.currentUser.uid,
              createdAt: new Date().toISOString()
            });
          } catch (txErr) {
            console.error("Firestore logging transaction error:", txErr);
          }
        }

        setRechargeSuccess(true);
        showToast(
          lang === 'ar' ? 'تم شحن وتفعيل محاولات توليد السيرة الذاتية بنجاح!' : 'Successfully recharged credits!',
          'success'
        );
      } else {
        setRechargeErrorMsg(response.message || (lang === 'ar' ? 'فشل التفعيل المالي.' : 'Financial verification failed.'));
        showToast(
          lang === 'ar' ? 'فشل الاشتراك! لم يتم التحقق من المبلغ أو رقم العملية.' : 'Subscription failed! Verification mismatch.',
          'error'
        );
      }
    } catch (err: any) {
      console.error(err);
      setRechargeErrorMsg(lang === 'ar' ? 'حدث خطأ غير متوقع أثناء معالجة الإشعار بالذكاء الاصطناعي.' : 'An unexpected error occurred during AI validation.');
      showToast(
        lang === 'ar' ? 'حدث خطأ أثناء الاتصال بالخادم.' : 'Error contacting verification server.',
        'error'
      );
    } finally {
      setRechargeVerifying(false);
    }
  };

  const handleResetForm = () => {
    localStorage.removeItem('cv_fullName');
    localStorage.removeItem('cv_phone');
    localStorage.removeItem('cv_email');
    localStorage.removeItem('cv_address');
    localStorage.removeItem('cv_education');
    localStorage.removeItem('cv_school');
    localStorage.removeItem('cv_objective');
    localStorage.removeItem('cv_experience');
    localStorage.removeItem('cv_skills');
    localStorage.removeItem('cv_languages');
    localStorage.removeItem('cv_courses');
    localStorage.removeItem('cv_hobbies');
    localStorage.removeItem('cv_photo');
    
    // Set a flag to show success toast after page reload
    localStorage.setItem('form_reset_performed', 'true');
    
    // Perform full page reload to completely start from scratch as user requested
    window.location.reload();
  };

  const showToast = (text: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToastMsg({ text, type });
    setTimeout(() => {
      setToastMsg(null);
    }, 4500);
  };

  // Pre-configured dynamic model based on state
  const cvData: CVData = {
    fullName: fullName || (cvLang === 'ar' ? 'عبدالجليل أحمد سلمان' : 'Abdeljalil Ahmed Salman'),
    phone: phone || '07700000000',
    email: email || 'zayedslman44@gmail.com',
    address: address || (cvLang === 'ar' ? 'البصرة، العراق' : 'Basra, Iraq'),
    objective: targetObjective || (cvLang === 'ar' 
      ? 'أخصائي تكنولوجيا معلومات ومطور نظم متميز، أسعى لتسخير مهاراتي البرمجية المتقدمة في هندسة المواقع وبناء قواعد البيانات السحابية لتحقيق أهداف المؤسسات بكفاءة.' 
      : 'Eager and result-driven Information Technology specialist seeking to leverage expert web engineering, database design, and cloud architecture capacities to drive operational speed.'),
    education: education || (cvLang === 'ar' ? 'بكالوريوس علوم الحاسوب ونظم المعلومات' : 'B.Sc. in Computer Science & IT'),
    school: school || (cvLang === 'ar' ? 'جامعة البصرة' : 'University of Basrah'),
    skills: cleanSplit(skillsRaw).length > 0 ? cleanSplit(skillsRaw) : (cvLang === 'ar' ? ['تطوير الويب', 'React', 'TypeScript', 'Node.js', 'تصميم قواعد البيانات'] : ['Web Development', 'React', 'TypeScript', 'Node.js', 'Database Architecture']),
    languages: cleanSplit(languagesRaw).length > 0 ? cleanSplit(languagesRaw) : (cvLang === 'ar' ? ['العربية (الأم)', 'الإنجليزية (متقدم)'] : ['Arabic (Native)', 'English (Professional)']),
    courses: cleanSplit(coursesRaw).length > 0 ? cleanSplit(coursesRaw) : (cvLang === 'ar' ? ['دورة هندسة البرمجيات المتكاملة', 'إدارة المشاريع بالرؤى الحيثية'] : ['Certified Full-Stack Engineering Bootcamp', 'Agile Product & Solutions Management']),
    experience: experience || (cvLang === 'ar' 
      ? 'متدرب تطوير برمجيات الويب - شركة السحابة الزرقاء (٢٠٢٤ - ٢٠٢٥)\n• تطوير وتجهيز واجهات المستخدم التفاعلية باستخدام React وTailwind.\n• تحسين أداء استعلامات قواعد البيانات لخدمة العملاء المحليين بشكل أفضل.' 
      : 'Software Systems Intern - Blue Cloud IT (2024 - 2025)\n• Created highly cohesive and elegant user system frontends using React.\n• Optimized back-end database querying speeds to enhance client satisfaction.'),
    hobbies: cleanSplit(hobbiesRaw).length > 0 ? cleanSplit(hobbiesRaw) : (cvLang === 'ar' ? ['البحث التكنولوجي', 'العمل المجتمعي', 'برمجة البرامج مفتوحة المصدر'] : ['Technology Research', 'Community Volunteering', 'Hacking Open Source Systems']),
    photo: photo || undefined
  };

  // AI Polish generation
  const handleAIPolish = async () => {
    if (tokens <= 0) {
      showToast(
        lang === 'ar' 
          ? 'رصيدك غير كافٍ لتوليد السيرة بالذكاء الاصطناعي. اضغط على أيقونة البروفايل لشحن الرصيد مجاناً!' 
          : 'Insufficient sandbox credits! Open your profile icon to add more credits free.',
        'error'
      );
      return;
    }

    setAiLoading(true);

    try {
      const payload = {
        fullName: fullName || (cvLang === 'ar' ? 'عبدالجليل أحمد سلمان' : 'Abdeljalil Ahmed Salman'),
        phone: phone || '07700000000',
        email: email || 'zayedslman44@gmail.com',
        address: address || (cvLang === 'ar' ? 'البصرة، العراق' : 'Basra, Iraq'),
        education: education || (cvLang === 'ar' ? 'بكالوريوس علوم الحاسوب ونظم المعلومات' : 'B.Sc. in Computer Science & IT'),
        school: school || (cvLang === 'ar' ? 'جامعة البصرة' : 'University of Basrah'),
        skills: cleanSplit(skillsRaw),
        languages: cleanSplit(languagesRaw),
        courses: cleanSplit(coursesRaw),
        experience: experience || (cvLang === 'ar' ? 'مثال على الخبرات...' : 'Sample experience...'),
        hobbies: cleanSplit(hobbiesRaw),
        targetObjective: targetObjective || (cvLang === 'ar' ? 'الهدف المهني...' : 'Career objectives...'),
        cvLang
      };

      const responseString = await generateContentAIStream(payload);
      const parsed = JSON.parse(responseString);

      if (parsed.fullName) handleStateChange('fullName', parsed.fullName, setFullName);
      if (parsed.phone) handleStateChange('phone', parsed.phone, setPhone);
      if (parsed.email) handleStateChange('email', parsed.email, setEmail);
      if (parsed.address) handleStateChange('address', parsed.address, setAddress);
      if (parsed.objective) handleStateChange('objective', parsed.objective, setTargetObjective);
      if (parsed.education) handleStateChange('education', parsed.education, setEducation);
      if (parsed.school) handleStateChange('school', parsed.school, setSchool);
      if (parsed.experience) handleStateChange('experience', parsed.experience, setExperience);
      
      if (parsed.skills) handleStateChange('skills', parsed.skills.join(', '), setSkillsRaw);
      if (parsed.languages) handleStateChange('languages', parsed.languages.join(', '), setLanguagesRaw);
      if (parsed.courses) handleStateChange('courses', parsed.courses.join(', '), setCoursesRaw);
      if (parsed.hobbies) handleStateChange('hobbies', parsed.hobbies.join(', '), setHobbiesRaw);

      // Spend token
      const nextTokens = tokens - 1;
      await syncTokens(nextTokens);

      setIsGenerated(true);
      showToast(
        lang === 'ar' ? 'تمت صياغة وتحسين السيرة بالذكاء الاصطناعي بنجاح!' : 'AI polished and refined your resume details beautifully!',
        'success'
      );

      // Scroll smoothly to CV section
      setTimeout(() => {
        cvSectionRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 300);

    } catch (err: any) {
      console.error(err);
      showToast(
        lang === 'ar' ? 'حدث خطأ أثناء صياغة السيرة الذاتية عبر خوادم الذكاء الاصطناعي.' : 'AI network response error occurred.',
        'error'
      );
    } finally {
      setAiLoading(false);
    }
  };

  // Instant local generation (No AI polishing)
  const handleInstantGenerate = () => {
    setIsGenerated(true);
    showToast(
      lang === 'ar' ? 'تم توليد السيرة الذاتية ومعاينة A4 بنجاح!' : 'Successfully generated standard CV and mapped elements instantly!',
      'success'
    );
    // Scroll smoothly to CV section
    setTimeout(() => {
      cvSectionRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, 300);
  };

  // History system controllers
  const saveCurrentToHistory = async () => {
    const newItem: SavedCVItem = {
      id: Date.now().toString(),
      name: fullName || (cvLang === 'ar' ? 'سيرة معتمدة جديدة' : 'New Standard CV'),
      timestamp: new Date().toLocaleDateString(lang === 'ar' ? 'ar-IQ' : 'en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      }),
      cvLang: cvLang,
      data: {
        fullName: fullName,
        phone: phone,
        email: email,
        address: address,
        objective: targetObjective,
        education: education,
        school: school,
        experience: experience,
        skills: cleanSplit(skillsRaw),
        languages: cleanSplit(languagesRaw),
        courses: cleanSplit(coursesRaw),
        hobbies: cleanSplit(hobbiesRaw),
        photo: photo || undefined
      }
    };

    const updated = [newItem, ...historyList];
    setHistoryList(updated);
    localStorage.setItem('saved_cv_list', JSON.stringify(updated));

    // Firebase Firestore Sync
    if (auth.currentUser) {
      try {
        const docRef = doc(db, 'exams', newItem.id);
        await setDoc(docRef, {
          id: newItem.id,
          ownerId: auth.currentUser.uid,
          title: newItem.name,
          lesson: JSON.stringify(newItem.data),
          subject: newItem.cvLang,
          created_at: new Date().toISOString()
        });
      } catch (err) {
        console.error("Firestore Save CV failed:", err);
      }
    }

    showToast(
      lang === 'ar' ? 'تم حفظ النسخة الحالية في سجل السير الذاتية بنجاح!' : 'Successfully saved present copy to your profile history!',
      'success'
    );
  };

  const loadHistoryItem = (item: SavedCVItem) => {
    setFullName(item.data.fullName || '');
    setPhone(item.data.phone || '');
    setEmail(item.data.email || '');
    setAddress(item.data.address || '');
    setTargetObjective(item.data.objective || '');
    setEducation(item.data.education || '');
    setSchool(item.data.school || '');
    setExperience(item.data.experience || '');
    setSkillsRaw(item.data.skills?.join(', ') || '');
    setLanguagesRaw(item.data.languages?.join(', ') || '');
    setCoursesRaw(item.data.courses?.join(', ') || '');
    setHobbiesRaw(item.data.hobbies?.join(', ') || '');
    setPhoto(item.data.photo || '');
    setCvLang(item.cvLang);

    // Save states to local storage to persist
    localStorage.setItem('cv_fullName', item.data.fullName || '');
    localStorage.setItem('cv_phone', item.data.phone || '');
    localStorage.setItem('cv_email', item.data.email || '');
    localStorage.setItem('cv_address', item.data.address || '');
    localStorage.setItem('cv_objective', item.data.objective || '');
    localStorage.setItem('cv_education', item.data.education || '');
    localStorage.setItem('cv_school', item.data.school || '');
    localStorage.setItem('cv_experience', item.data.experience || '');
    localStorage.setItem('cv_skills', item.data.skills?.join(', ') || '');
    localStorage.setItem('cv_languages', item.data.languages?.join(', ') || '');
    localStorage.setItem('cv_courses', item.data.courses?.join(', ') || '');
    localStorage.setItem('cv_hobbies', item.data.hobbies?.join(', ') || '');
    localStorage.setItem('cv_photo', item.data.photo || '');

    setIsGenerated(true);
    setProfileOpen(false); // close panel after load
    showToast(
      lang === 'ar' ? 'تم استرجاع السيرة الذاتية المحددة بنجاح!' : 'Restored selected historic resume details into workspace!',
      'success'
    );
  };

  const deleteHistoryItem = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation(); // prevent loading item
    const filtered = historyList.filter(item => item.id !== id);
    setHistoryList(filtered);
    localStorage.setItem('saved_cv_list', JSON.stringify(filtered));

    // Firebase Firestore Sync
    if (auth.currentUser) {
      try {
        await deleteDoc(doc(db, 'exams', id));
      } catch (err) {
        console.error("Firestore Delete CV failed:", err);
      }
    }

    showToast(
      lang === 'ar' ? 'تم حذف السيرة الذاتية من السجل.' : 'Removed historical record from registry.',
      'info'
    );
  };

  const printHistoryItem = (item: SavedCVItem) => {
    setFullName(item.data.fullName || '');
    setPhone(item.data.phone || '');
    setEmail(item.data.email || '');
    setAddress(item.data.address || '');
    setTargetObjective(item.data.objective || '');
    setEducation(item.data.education || '');
    setSchool(item.data.school || '');
    setExperience(item.data.experience || '');
    setSkillsRaw(item.data.skills?.join(', ') || '');
    setLanguagesRaw(item.data.languages?.join(', ') || '');
    setCoursesRaw(item.data.courses?.join(', ') || '');
    setHobbiesRaw(item.data.hobbies?.join(', ') || '');
    setPhoto(item.data.photo || '');
    setCvLang(item.cvLang);
    setIsGenerated(true);
    
    const isInIframe = window.self !== window.top;
    if (isInIframe) {
      // Save details to localStorage so they load on the newly opened tab
      localStorage.setItem('cv_fullName', item.data.fullName || '');
      localStorage.setItem('cv_phone', item.data.phone || '');
      localStorage.setItem('cv_email', item.data.email || '');
      localStorage.setItem('cv_address', item.data.address || '');
      localStorage.setItem('cv_objective', item.data.objective || '');
      localStorage.setItem('cv_education', item.data.education || '');
      localStorage.setItem('cv_school', item.data.school || '');
      localStorage.setItem('cv_experience', item.data.experience || '');
      localStorage.setItem('cv_skills', item.data.skills?.join(', ') || '');
      localStorage.setItem('cv_languages', item.data.languages?.join(', ') || '');
      localStorage.setItem('cv_courses', item.data.courses?.join(', ') || '');
      localStorage.setItem('cv_hobbies', item.data.hobbies?.join(', ') || '');
      localStorage.setItem('cv_photo', item.data.photo || '');
      localStorage.setItem('app_cv_lang', item.cvLang);
      
      showToast(
        lang === 'ar' 
          ? 'يرجى السماح بفتح نافذة جديدة لحفظ وطباعة ملف الـ PDF بنجاح.' 
          : 'Please allow opening a new tab to download the PDF successfully.',
        'info'
      );
      try {
        window.open(window.location.origin + window.location.pathname + '?print=true', '_blank');
      } catch (err) {
        window.print();
      }
    } else {
      setTimeout(() => {
        window.print();
      }, 350);
    }
  };

  const handleDownloadPDF = () => {
    const isInIframe = window.self !== window.top;
    if (isInIframe) {
      showToast(
        lang === 'ar' 
          ? 'يرجى السماح بفتح نافذة جديدة لحفظ وطباعة ملف الـ PDF بنجاح.' 
          : 'Please allow opening a new tab to download the PDF successfully.',
        'info'
      );
      try {
        window.open(window.location.origin + window.location.pathname + '?print=true', '_blank');
      } catch (err) {
        window.print();
      }
    } else {
      window.print();
    }
  };

  const currentTranslation = translations[lang];
  const appDir = lang === 'ar' ? 'rtl' : 'ltr';

  return (
    <div className="min-h-screen flex flex-col font-sans bg-[#F4F6F9] text-slate-900 selection:bg-emerald-200" style={{ direction: appDir }}>
      
      {/* Toast notifications */}
      {toastMsg && (
        <div className="fixed bottom-6 right-6 left-6 md:left-auto md:w-96 z-55 animate-bounce shadow-2xl p-4 rounded-xl border flex items-center justify-between text-xs font-bold bg-white text-slate-800 border-slate-200 no-print">
          <div className="flex items-center gap-2">
            <span className="text-base">
              {toastMsg.type === 'success' ? '🎉' : toastMsg.type === 'error' ? '⚠️' : 'ℹ️'}
            </span>
            <p className="leading-relaxed">{toastMsg.text}</p>
          </div>
          <button onClick={() => setToastMsg(null)} className="p-1 hover:bg-slate-100 rounded-full transition text-slate-400">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Premium Elegant Header (No Print) */}
      <header className="bg-white border-b border-slate-200/80 sticky top-0 z-40 no-print shadow-xs">
        <div className="max-w-7xl mx-auto px-4 py-4 flex justify-between items-center relative">
          
          {/* Logo & Intro */}
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-emerald-500 rounded-2xl flex items-center justify-center text-white text-2xl font-black shadow-md border-2 border-emerald-400 animate-pulse">
              📄
            </div>
            <div>
              <h1 className="font-extrabold text-sm md:text-xl text-slate-900 tracking-tight Cairo leading-tight flex items-center gap-1.5 matches-title">
                {currentTranslation.title}
                <span className="text-[10px] bg-red-500 text-white font-mono px-2 py-0.5 rounded-full uppercase tracking-wider">v3.5</span>
              </h1>
              <p className="text-[10px] md:text-xs text-slate-500 font-medium mt-0.5 max-w-md hidden sm:block">
                {currentTranslation.subtitle}
              </p>
            </div>
          </div>

          {/* Top Settings and Profile Icon (Specifically in Top Left on layout) */}
          <div className="flex items-center gap-3 animate-fade-in no-print">
            
            {/* Visual Wallet & Balance Badge */}
            <div className="flex items-center gap-1.5 bg-gradient-to-r from-amber-50 to-orange-50 text-amber-900 border-2 border-amber-500/30 px-3 py-1.5 rounded-2xl shadow-xs">
              <span className="text-sm">🪙</span>
              <div className="flex flex-col text-right">
                <span className="text-[8px] font-black uppercase text-amber-600/80 tracking-widest leading-none">
                  {lang === 'ar' ? 'الرصيد المالي' : 'FINANCIAL BALANCE'}
                </span>
                <span className="text-[11px] font-black font-mono mt-0.5 leading-tight text-amber-800">
                  {tokens === 0 ? (lang === 'ar' ? 'صفر' : '0') : `${tokens * 500} ${lang === 'ar' ? 'جنية' : 'SDG'}`}
                </span>
              </div>
            </div>

            {/* Lang switcher */}
            <div className="flex items-center gap-0.5 bg-slate-100 p-1 rounded-xl border border-slate-200/50">
              <button
                type="button"
                onClick={() => handleUiLangChange('ar')}
                className={`px-3 py-1.5 text-xs font-extrabold rounded-lg transition-all duration-200 cursor-pointer ${
                  lang === 'ar' ? 'bg-white text-emerald-800 shadow-md' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                العربية
              </button>
              <button
                type="button"
                onClick={() => handleUiLangChange('en')}
                className={`px-3 py-1.5 text-xs font-extrabold rounded-lg transition-all duration-200 cursor-pointer ${
                  lang === 'en' ? 'bg-white text-emerald-800 shadow-md' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                English
              </button>
            </div>

            {/* Profile Dropdown Trigger (أيقونة البروفايل) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setProfileOpen(!profileOpen)}
                className="w-10 h-10 bg-gradient-to-tr from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 text-white rounded-full flex items-center justify-center shadow-lg border-2 border-white ring-2 ring-emerald-500/10 hover:ring-emerald-500/30 transition cursor-pointer"
                title={lang === 'ar' ? 'الملف الشخصي المحفوظ والسجل' : 'Profile & Registry'}
              >
                <User size={18} />
              </button>

              {/* Profile dropdown square panel */}
              {profileOpen && (
                <div 
                  id="profile-dropdown-square"
                  className="absolute top-14 left-0 z-50 bg-white border-4 border-slate-900 shadow-2xl p-4 rounded-3xl w-72 text-right rtl:text-right ltr:text-left text-slate-800 flex flex-col justify-start gap-2.5 animate-in fade-in slide-in-from-top-3 duration-200"
                >
                  {/* Logged in User Information Card */}
                  <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200 text-right space-y-1">
                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{lang === 'ar' ? 'معلومات الحساب السحابي' : 'Cloud Account Info'}</p>
                    <p className="text-xs font-extrabold text-slate-800 truncate" title={fbUser?.email}>
                      {fbUser?.email || (lang === 'ar' ? 'حساب زائر غير مسجل' : 'Unregistered Guest Session')}
                    </p>
                    <p className="text-[9px] font-bold text-teal-800 bg-teal-50 px-2 py-0.5 rounded-full inline-block">
                      {(!fbUser || fbUser.isAnonymous) ? (lang === 'ar' ? 'جلسة مؤقتة' : 'Temporary Session') : (lang === 'ar' ? 'حساب معتمد نشط' : 'Active Verified Account')}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('history');
                      setProfileOpen(false);
                    }}
                    className="w-full py-2 bg-slate-100 hover:bg-slate-200 text-slate-900 rounded-xl text-xs font-black transition flex items-center justify-between px-3 border border-slate-300 cursor-pointer duration-150"
                  >
                    <span className="flex items-center gap-1.5 flex-row-reverse">
                      <span>📁</span>
                      <span>{lang === 'ar' ? 'صفحة السجل' : 'Resumes Registry'}</span>
                    </span>
                    <span className="text-[9px] bg-slate-900 text-white font-mono px-2 py-0.5 rounded-full font-bold">
                      {historyList.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleOpenRecharge}
                    className="w-full py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-950 rounded-xl text-xs font-black transition flex items-center justify-between px-3 border border-emerald-250 cursor-pointer duration-150"
                  >
                    <span className="flex items-center gap-1.5 flex-row-reverse">
                      <span>💳</span>
                      <span>{lang === 'ar' ? 'شحن الرصيد المالي' : 'Recharge balance'}</span>
                    </span>
                    <span className="text-[9px] bg-emerald-600 text-white font-mono px-2.5 py-0.5 rounded-full font-bold">
                      {tokens === 0 ? (lang === 'ar' ? 'صفر' : '0') : `${tokens * 500} ${lang === 'ar' ? 'جنية' : 'SDG'}`}
                    </span>
                  </button>

                  {/* Auth Action Buttons: Login with Google/Logout */}
                  {(!fbUser || fbUser.isAnonymous) ? (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const provider = new GoogleAuthProvider();
                          await signInWithPopup(auth, provider);
                          setProfileOpen(false);
                          showToast(lang === 'ar' ? 'تم تسجيل الدخول السحابي بـ Google بنجاح 🎉' : 'Signed in with Google successfully 🎉', 'success');
                        } catch (err: any) {
                          console.error(err);
                          showToast(lang === 'ar' ? 'فشل تسجيل الدخول بـ Google' : 'Google sign in failed', 'error');
                        }
                      }}
                      className="w-full py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-[10px] font-black transition flex items-center justify-center gap-1.5 cursor-pointer mt-1"
                    >
                      <span>🌐</span>
                      <span>{lang === 'ar' ? 'ترقية الحساب وتسجيل بـ Google' : 'Upgrade & Sign in with Google'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await signOut(auth);
                          setTokens(5);
                          setHistoryList([]);
                          setProfileOpen(false);
                          showToast(lang === 'ar' ? 'تم تسجيل الخروج وتصفير الجلسة.' : 'Signed out of your session successfully.', 'info');
                        } catch (err: any) {
                          console.error(err);
                        }
                      }}
                      className="w-full py-2 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-xl text-[10px] font-black transition flex items-center justify-center gap-1.5 cursor-pointer mt-1"
                    >
                      <span>🚪</span>
                      <span>{lang === 'ar' ? 'تسجيل الخروج' : 'Log out'}</span>
                    </button>
                  )}
                </div>
              )}
            </div>

          </div>
        </div>
      </header>

      {/* Main Workspace Layout (Print excludes everything other than printable area) */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 py-8 space-y-8 no-print">
        
        {activeTab === 'main' && (
          <>
        
        {/* Banner with Zayed Salman reference */}
        <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-xs flex flex-col md:flex-row justify-between items-center gap-4">
          <div className="text-right rtl:text-right ltr:text-left">
            <span className="inline-block px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 text-[10px] font-extrabold uppercase tracking-widest mb-2 border border-emerald-150">
              {lang === 'ar' ? 'لوحة تحكم ذكية' : 'Professional Dashboard'}
            </span>
            <h2 className="font-black text-lg text-slate-900 Cairo leading-snug">
              {lang === 'ar' ? 'منصة بناء وتصميم السيرة الذاتية القياسية A4 بالذكاء الصناعي' : 'Standard Certified A4 CV Creator & Design Optimizer'}
            </h2>
            <p className="text-[11px] text-slate-500 font-medium mt-1">
              {lang === 'ar' ? 'تعديل مرن، صياغة منقحة، وتصدير فوري مع خيار إخفاء المعاينة والطباعة المباشرة.' : 'Highly optimized structure engineered with flawless padding density for modern HR algorithms.'}
            </p>
          </div>
          
          <div className="flex flex-wrap gap-2.5 shrink-0 justify-center">
            {/* Quick language toggle for generated document language */}
            <div className="flex items-center gap-1.5 bg-slate-100 p-1.5 rounded-2xl border border-slate-200">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider px-1">
                {lang === 'ar' ? 'لغة الـ CV Generated:' : 'CV Target Language:'}
              </span>
              <button
                type="button"
                onClick={() => handleCvLangChange('ar')}
                className={`px-3 py-1 text-xs font-bold rounded-xl transition ${
                  cvLang === 'ar' ? 'bg-white text-emerald-800 shadow-sm font-extrabold' : 'text-slate-500'
                }`}
              >
                العربية
              </button>
              <button
                type="button"
                onClick={() => handleCvLangChange('en')}
                className={`px-3 py-1 text-xs font-bold rounded-xl transition ${
                  cvLang === 'en' ? 'bg-white text-emerald-800 shadow-sm font-extrabold' : 'text-slate-500'
                }`}
              >
                English
              </button>
            </div>
          </div>
        </div>

        {/* Form Panel Container ("شكل لوحة المدخلات احترافي") */}
        <div className="bg-white border border-slate-200/80 rounded-3xl p-6 md:p-8 shadow-sm space-y-8">
          
          <div className="flex justify-between items-center border-b border-slate-150 pb-5">
            <div className="text-right rtl:text-right ltr:text-left">
              <h3 className="font-black text-base text-slate-900 tracking-tight flex items-center gap-2">
                <span className="p-1 px-1.5 bg-emerald-50 text-emerald-700 rounded-lg text-xs font-black">1</span>
                {currentTranslation.enterDetails}
              </h3>
              <p className="text-[10px] text-slate-400 font-medium mt-1">
                {lang === 'ar' ? 'املأ تفاصيل معلوماتك بدقة، وسنصيغها بشكل مثالي.' : 'Fill in your info carefully. Our tool styles and structures it for you.'}
              </p>
            </div>

            {/* Reload & clear panel button */}
            <button
              type="button"
              onClick={handleResetForm}
              className="py-1.5 px-3 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs duration-150"
              title={lang === 'ar' ? 'إعادة تحميل وتصفير لكافة مدخلات اللوحة' : 'Reload & Reset Form'}
            >
              <span>🔄</span>
              <span>{lang === 'ar' ? 'إعادة تحميل وتصفير اللوحة' : 'Reload & Clear'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8 text-slate-800 text-right rtl:text-right ltr:text-left">
            
            {/* Left/Right Column: Personal Details & Picture upload! */}
            <div className="space-y-5">
              
              <div className="bg-slate-50/50 p-4 rounded-2xl border border-slate-200/60 space-y-4">
                <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest block border-b border-slate-150 pb-2 flex items-center gap-1">
                  <User size={12} className="text-emerald-700" />
                  {lang === 'ar' ? 'المعلومات الأساسية والصورة الشخصية' : 'Personal Profile & Optional Picture'}
                </span>

                {/* Optional Portrait Upload Trigger ("امكانية اضافة صورة في CV اختياري") */}
                <div className="flex items-center gap-4 py-1.5 bg-white p-3 rounded-xl border border-slate-200/80">
                  <div className="shrink-0">
                    {photo ? (
                      <div className="relative">
                        <img 
                          src={photo} 
                          alt="CV Avatar" 
                          className="w-16 h-20 object-cover rounded-lg border-2 border-emerald-500/30 shadow-md bg-slate-50"
                        />
                        <button
                          onClick={removePhoto}
                          className="absolute -top-2 -right-2 p-1 bg-red-100 hover:bg-red-200 text-red-700 rounded-full shadow-md hover:scale-105 transition"
                          title={lang === 'ar' ? 'مسح الصورة' : 'Remove Photo'}
                        >
                          <X size={10} />
                        </button>
                      </div>
                    ) : (
                      <div className="w-16 h-20 bg-slate-100 rounded-lg border-2 border-dashed border-slate-300 flex flex-col items-center justify-center text-slate-400">
                        <ImageIcon size={18} />
                        <span className="text-[8px] mt-1 font-bold text-slate-400 text-center leading-tight">بلا صورة</span>
                      </div>
                    )}
                  </div>
                  
                  <div className="flex-1 space-y-1.5">
                    <p className="text-[11px] font-extrabold text-slate-700">
                      {lang === 'ar' ? 'الصورة الشخصية (اختيارية)' : 'Profile Photo (Optional)'}
                    </p>
                    <p className="text-[9px] text-slate-400 leading-tight">
                      {lang === 'ar' ? 'يقبل صيغ JPG/PNG بحجم أقصى 2 ميجابايت.' : 'Accepts JPG/PNG up to 2MB. Appends instantly on right-header.'}
                    </p>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/50 text-emerald-800 text-[10px] font-extrabold rounded-lg transition-all cursor-pointer"
                      >
                        {photo ? (lang === 'ar' ? 'تغيير الصورة' : 'Change Photo') : (lang === 'ar' ? 'رفع صورة' : 'Upload Image')}
                      </button>
                      {photo && (
                        <button
                          type="button"
                          onClick={removePhoto}
                          className="px-2 py-1.5 hover:bg-rose-50 text-rose-700 text-[10px] font-bold rounded-lg transition"
                        >
                          {lang === 'ar' ? 'إزالة' : 'Clear'}
                        </button>
                      )}
                    </div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoUpload}
                      className="hidden"
                    />
                  </div>
                </div>

                {/* Full name input */}
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">
                    {currentTranslation.fullName}
                  </label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => handleStateChange('fullName', e.target.value, setFullName)}
                    placeholder={cvLang === 'ar' ? 'عبدالجليل أحمد سلمان' : 'Abdeljalil Ahmed Salman'}
                    className="w-full px-4 py-2.5 bg-white border border-slate-200/90 rounded-xl text-xs md:text-sm shadow-2xs outline-none focus:ring-2 focus:ring-emerald-500/10 focus:border-emerald-500 transition-all font-semibold"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">
                      {currentTranslation.phone}
                    </label>
                    <input
                      type="text"
                      value={phone}
                      onChange={(e) => handleStateChange('phone', e.target.value, setPhone)}
                      placeholder="07700000000"
                      className="w-full px-4 py-2.5 bg-white border border-slate-200/90 rounded-xl text-xs md:text-sm font-mono shadow-2xs outline-none focus:ring-2 focus:ring-emerald-500/10 focus:border-emerald-500 transition-all font-semibold"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">
                      {currentTranslation.address}
                    </label>
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => handleStateChange('address', e.target.value, setAddress)}
                      placeholder={cvLang === 'ar' ? 'البصرة، العراق' : 'Basra, Iraq'}
                      className="w-full px-4 py-2.5 bg-white border border-slate-200/90 rounded-xl text-xs md:text-sm shadow-2xs outline-none focus:ring-2 focus:ring-emerald-500/10 focus:border-emerald-500 transition-all font-semibold"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">
                    {currentTranslation.email}
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => handleStateChange('email', e.target.value, setEmail)}
                    placeholder="zayedslman44@gmail.com"
                    className="w-full px-4 py-2.5 bg-white border border-slate-200/90 rounded-xl text-xs md:text-sm font-mono shadow-2xs outline-none focus:ring-2 focus:ring-emerald-500/10 focus:border-emerald-500 transition-all font-semibold"
                  />
                </div>
              </div>

              {/* Education section */}
              <div className="bg-slate-50/50 p-4 rounded-2xl border border-slate-200/60 space-y-4">
                <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest block border-b border-slate-150 pb-2 flex items-center gap-1">
                  <GraduationCap size={13} className="text-emerald-700" />
                  {lang === 'ar' ? 'المسار التعليمي والدرجة الأكاديمية' : 'Education & Credentials'}
                </span>

                <div className="grid grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">
                      {currentTranslation.education}
                    </label>
                    <input
                      type="text"
                      value={education}
                      onChange={(e) => handleStateChange('education', e.target.value, setEducation)}
                      placeholder={cvLang === 'ar' ? 'بكالوريوس علوم الحاسوب' : 'B.Sc. in Computer Science'}
                      className="w-full px-4 py-2.5 bg-white border border-slate-200/90 rounded-xl text-xs md:text-sm shadow-2xs outline-none focus:ring-2 focus:ring-emerald-500/10 focus:border-emerald-500 transition-all font-semibold"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">
                      {currentTranslation.school}
                    </label>
                    <input
                      type="text"
                      value={school}
                      onChange={(e) => handleStateChange('school', e.target.value, setSchool)}
                      placeholder={cvLang === 'ar' ? 'جامعة البصرة' : 'University of Basrah'}
                      className="w-full px-4 py-2.5 bg-white border border-slate-200/90 rounded-xl text-xs md:text-sm shadow-2xs outline-none focus:ring-2 focus:ring-emerald-500/10 focus:border-emerald-500 transition-all font-semibold"
                    />
                  </div>
                </div>
              </div>

            </div>

            {/* Middle/Left Column: Objectives, Experiences, Skills, Languages, Courses */}
            <div className="space-y-5">
              
              {/* Career profile text */}
              <div className="bg-slate-50/50 p-4 rounded-2xl border border-slate-200/60 space-y-3.5">
                <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest block border-b border-slate-150 pb-2 flex items-center gap-1">
                  <Compass size={13} className="text-emerald-700" />
                  {currentTranslation.objective}
                </span>
                
                <textarea
                  rows={3}
                  value={targetObjective}
                  onChange={(e) => handleStateChange('objective', e.target.value, setTargetObjective)}
                  placeholder={cvLang === 'ar' 
                    ? 'اكتب هنا ملخصاً لخبراتك وأهدافك المهنية الراقية لجذب انتباه مسؤولي التوظيف...' 
                    : 'Write a stellar executive profile statement summarizing your core values...'}
                  className="w-full px-4 py-3 bg-white border border-slate-200/90 rounded-xl text-xs md:text-sm shadow-2xs outline-none focus:ring-2 focus:ring-emerald-500/10 focus:border-emerald-500 transition-all font-semibold resize-none leading-relaxed"
                />
              </div>

              {/* Work experiences bullet text */}
              <div className="bg-slate-50/50 p-4 rounded-2xl border border-slate-200/60 space-y-3.5">
                <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest block border-b border-slate-150 pb-2 flex items-center gap-1">
                  <Briefcase size={13} className="text-emerald-700" />
                  {currentTranslation.experience}
                </span>

                <textarea
                  rows={4}
                  value={experience}
                  onChange={(e) => handleStateChange('experience', e.target.value, setExperience)}
                  placeholder={cvLang === 'ar' 
                    ? 'مثال:\nمتدرب تطوير برمجيات الويب - شركة التقنية (٢٠٢٤)\n• تجهيز واجهات المستخدم التفاعلية باستخدام React.\n• تقليص أوقات استعلامات قواعد البيانات.' 
                    : 'Example:\nWeb Development Intern - IT Cloud (2024 - 2025)\n• Coded reusable UI components using Tailwind.\n• Back-end optimization for responsive speed.'}
                  className="w-full px-4 py-3 bg-white border border-slate-200/90 rounded-xl text-xs md:text-sm font-mono shadow-2xs outline-none focus:ring-2 focus:ring-emerald-500/10 focus:border-emerald-500 transition-all resize-none leading-relaxed"
                />
              </div>

              {/* Grid of tags */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">
                    {currentTranslation.skills}
                  </label>
                  <input
                    type="text"
                    value={skillsRaw}
                    onChange={(e) => handleStateChange('skills', e.target.value, setSkillsRaw)}
                    placeholder={cvLang === 'ar' ? 'تطوير، إدارة خوادم، React' : 'React, Git, CSS'}
                    className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-xs shadow-2xs outline-none focus:ring-2 focus:ring-emerald-500/10 focus:border-emerald-500 transition-all font-semibold"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">
                    {currentTranslation.languages}
                  </label>
                  <input
                    type="text"
                    value={languagesRaw}
                    onChange={(e) => handleStateChange('languages', e.target.value, setLanguagesRaw)}
                    placeholder={cvLang === 'ar' ? 'العربية، الإنكليزية' : 'Arabic, English'}
                    className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-xs shadow-2xs outline-none focus:ring-2 focus:ring-emerald-500/10 focus:border-emerald-500 transition-all font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">
                    {currentTranslation.courses}
                  </label>
                  <input
                    type="text"
                    value={coursesRaw}
                    onChange={(e) => handleStateChange('courses', e.target.value, setCoursesRaw)}
                    placeholder={cvLang === 'ar' ? 'هندسة سحابية، دورة سيسكو' : 'AWS Certified, Agile Scrum'}
                    className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-xs shadow-2xs outline-none focus:ring-2 focus:ring-emerald-500/10 focus:border-emerald-500 transition-all font-semibold"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">
                    {currentTranslation.hobbies}
                  </label>
                  <input
                    type="text"
                    value={hobbiesRaw}
                    onChange={(e) => handleStateChange('hobbies', e.target.value, setHobbiesRaw)}
                    placeholder={cvLang === 'ar' ? 'القراءة، البحث البرمجي' : 'Chess, Open Source'}
                    className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-xs shadow-2xs outline-none focus:ring-2 focus:ring-emerald-500/10 focus:border-emerald-500 transition-all font-semibold"
                  />
                </div>
              </div>

            </div>

          </div>

          {/* Trigger Workspace buttons (No profile spending except for AI) */}
          <div className="pt-6 border-t border-slate-150 flex flex-col sm:flex-row gap-3.5">
            
            {/* Standard Instant generation */}
            <button
              type="button"
              onClick={handleInstantGenerate}
              className="flex-1 py-4 px-6 bg-slate-900 text-white font-black text-xs md:text-sm rounded-2xl transition hover:bg-slate-800 active:bg-black flex items-center justify-center gap-2 cursor-pointer shadow-md text-center"
            >
              <FileText size={18} />
              <span>{lang === 'ar' ? 'توليد السيرة بالمعلومات الحالية' : 'Generate with Current Details'}</span>
            </button>

            {/* Premium AI Polish */}
            <button
              type="button"
              onClick={handleAIPolish}
              disabled={aiLoading}
              className="flex-1 py-4 px-6 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-100 disabled:text-slate-400 disabled:border-slate-150 border-2 border-emerald-500 disabled:border-0 text-white font-black text-xs md:text-sm rounded-2xl transition duration-300 flex items-center justify-center gap-2.5 cursor-pointer shadow-lg"
            >
              {aiLoading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                  <span>{lang === 'ar' ? 'جاري الصياغة الفاخرة بالذكاء الاصطناعي...' : 'AI Refinement Active...'}</span>
                </>
              ) : (
                <>
                  <Sparkles size={18} className="text-amber-300" />
                  <span>{lang === 'ar' ? 'توليد صياغة ذكية بالذكاء الاصطناعي (يخصم رصيد)' : 'Polish with Premium Resume AI (Uses Credit)'}</span>
                </>
              )}
            </button>

          </div>

        </div>

        {/* Hidden-Until-Generated Printable Block ("لا يظهر الا اذا تم الضغط على توليد بعدها يظهر اسفل اللوحة") */}
        <div ref={cvSectionRef} className="space-y-6 pt-4">
          
          {!isGenerated ? (
            <div className="bg-gradient-to-br from-slate-100 to-slate-200/50 rounded-3xl p-8 md:p-12 text-center border-2 border-dashed border-slate-300 flex flex-col items-center justify-center space-y-4">
              <div className="w-16 h-16 bg-white shrink-0 rounded-full flex items-center justify-center shadow-lg border border-slate-250">
                <ArrowDown className="text-emerald-700 animate-bounce" size={24} />
              </div>
              <div className="max-w-md">
                <h4 className="font-extrabold text-sm md:text-base text-slate-800 Cairo tracking-tight mt-1">
                  {lang === 'ar' ? 'تصميم ورقة السيرة A4 جاهز...' : 'A4 Digital Resume Canvas Sandbox'}
                </h4>
                <p className="text-[11px] md:text-xs text-slate-500 leading-relaxed mt-1">
                  {lang === 'ar'
                    ? 'املأ البيانات السابقة واضغط على زر توليد بالأسفل، وسيظهر التصميم الاحترافي والجميل بدقة طباعة 100% هنا مباشرة.'
                    : 'Fill out the form fields above and press Generate to display your structured A4 PDF resume layout.'}
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-6 animate-in fade-in slide-in-from-bottom-5 duration-400">
              
              {/* Floating Layout Control Header */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row justify-between items-center gap-4 shadow-sm">
                <div className="text-right rtl:text-right ltr:text-left space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="flex h-2.5 w-2.5 rounded-full bg-emerald-500 ring-4 ring-emerald-100"></span>
                    <h4 className="font-black text-sm text-slate-900 tracking-tight">
                      {lang === 'ar' ? 'معاينة ورقة A4 للطباعة الفورية جاهزة 🎉' : 'Live Printable A4 PDF Canvas Perfected'}
                    </h4>
                  </div>
                  <p className="text-[11px] text-slate-500 max-w-lg leading-relaxed">
                    {lang === 'ar' 
                      ? 'تم تحسين الصياغة الرياضية لتلائم نظام الفرز الآلي وتصميم الفوليو. اضغط تفضيلاتك باليمين.' 
                      : 'Structured symmetrically to fit a single page perfectly. Feel free to download, print, or click save in header.'}
                  </p>
                </div>
                
                <div className="flex flex-wrap gap-2.5 w-full sm:w-auto">
                  
                  {/* Close/Hide Preview */}
                  <button
                    type="button"
                    onClick={() => {
                      setIsGenerated(false);
                      showToast(
                        lang === 'ar' ? 'تم إخفاء لوحة المعاينة.' : 'Preview panel hidden.',
                        'info'
                      );
                    }}
                    className="flex-1 sm:flex-initial px-4 py-3 border border-slate-250 text-slate-600 hover:bg-slate-50 text-xs font-bold rounded-xl transition cursor-pointer"
                  >
                    {lang === 'ar' ? 'إخفاء المعاينة' : 'Hide Preview'}
                  </button>

                  {/* Save to history */}
                  <button
                    type="button"
                    onClick={saveCurrentToHistory}
                    className="flex-1 sm:flex-initial px-4 py-3 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-black rounded-xl transition cursor-pointer"
                  >
                    💾 {lang === 'ar' ? 'حفظ بالسجل' : 'Save CV'}
                  </button>

                  {/* Print trigger */}
                  <button
                    type="button"
                    onClick={handleDownloadPDF}
                    className="flex-1 sm:flex-initial px-5 py-3 bg-[#0f172a] hover:bg-slate-800 text-white text-xs font-black rounded-xl flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    <Download size={14} />
                    <span>{currentTranslation.downloadPDF}</span>
                  </button>
                  
                </div>
              </div>

              {/* Real interactive document visual sheet holder */}
              <div className="bg-[#525659] p-4 sm:p-10 rounded-3xl border border-slate-600 shadow-2xl flex justify-center items-center overflow-x-auto select-none">
                <ExamTemplate lang={cvLang} data={cvData} />
              </div>

              {/* Fast interactive feedback standard info */}
              <div className="bg-emerald-50/50 border border-emerald-150 p-4 rounded-2xl flex items-start gap-2.5 text-right rtl:text-right ltr:text-left">
                <Info size={16} className="text-emerald-700 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="text-xs font-extrabold text-emerald-950">
                    {lang === 'ar' ? 'تلميحات هامة لتصدير مثالي:' : 'Important Guidelines for Perfect Exporting:'}
                  </p>
                  <p className="text-[10px] text-emerald-850 leading-relaxed">
                    {lang === 'ar' 
                      ? 'عند ضغط تحميل PDF، تأكد من تعيين "حجم الورق" على A4 في نافذة الطباعة، وتفعيل خيار "الخلفيات الرسومية" لضمان خروج الألوان والصورة بشكل متناسق ومذهل.' 
                      : 'In the system printing interface, select A4 paper size, set Margins to "None" or "Default", and enable "Background Graphics" for outstanding contrast output.'}
                  </p>
                </div>
              </div>

            </div>
          )}

        </div>
          </>
        )}

        {/* History tab page layout as requested */}
        {activeTab === 'history' && (
          <div className="bg-white border-4 border-slate-900 rounded-3xl p-6 md:p-8 shadow-2xl space-y-6 animate-in fade-in slide-in-from-bottom-5 duration-300 text-right rtl:text-right ltr:text-left">
            <div className="flex justify-between items-center border-b border-slate-150 pb-4 flex-row-reverse">
              <div>
                <h2 className="font-black text-xl text-slate-950 Cairo">
                  {lang === 'ar' ? '📁 سجل السير الذاتية وصناعاتك السابقة' : '📁 Your Resumes Archive & Historical Work'}
                </h2>
                <p className="text-xs text-slate-500 mt-1 font-semibold">
                  {lang === 'ar' ? 'تصفح، اعرض، أو اطبع وحمل أي سيرة قمت بإنشائها مسبقاً.' : 'Browse, examine, load, or print any CV you constructed earlier.'}
                </p>
              </div>
              <button
                onClick={() => setActiveTab('main')}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-900 rounded-xl text-xs font-black shadow-xs transition flex items-center gap-1.5 cursor-pointer"
              >
                <span>⬅️</span>
                <span>{lang === 'ar' ? 'الرجوع للمحرر' : 'Back to Editor'}</span>
              </button>
            </div>

            {historyList.length === 0 ? (
              <div className="text-center py-12 bg-slate-50 rounded-2xl border-2 border-dashed border-slate-250 flex flex-col items-center justify-center">
                <span className="text-4xl">📁</span>
                <h4 className="font-extrabold text-sm text-slate-600 mt-3">
                  {lang === 'ar' ? 'سجل السير الذاتية فارغ حالياً!' : 'There are no items saved in your history yet!'}
                </h4>
                <p className="text-xs text-slate-400 mt-1">
                  {lang === 'ar' ? 'املأ الحقول في المحرر، اضغط توليد، ثم احفظ السيرة في السجل لتراها هنا.' : 'Start entering information in the editor, click generate and save.'}
                </p>
                <button
                  onClick={() => setActiveTab('main')}
                  className="mt-4 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black transition cursor-pointer"
                >
                  {lang === 'ar' ? 'ابدأ الآن' : 'Start now'}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {historyList.map(item => (
                  <div key={item.id} className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 flex flex-col justify-between space-y-4 hover:border-emerald-500 hover:shadow-md transition-all duration-200 text-right">
                    <div className="flex justify-between items-start gap-4 flex-row-reverse">
                      <div className="space-y-1">
                        <h4 className="font-extrabold text-sm text-slate-900 line-clamp-1">{item.name}</h4>
                        <p className="text-[10px] text-slate-500 font-mono flex items-center justify-end gap-1 select-all">
                          <span>📅</span>
                          <span>{item.timestamp}</span>
                        </p>
                        <p className="text-[10px] bg-emerald-100 text-emerald-800 font-extrabold px-2 py-0.5 rounded-full inline-block">
                          {item.cvLang === 'ar' ? 'العربية' : 'English'}
                        </p>
                      </div>
                      <div className="p-2 bg-white rounded-xl border border-slate-150 shrink-0">
                        <FileText size={20} className="text-slate-600" />
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-200/60 flex gap-2">
                      <button
                        onClick={() => {
                          setSelectedHistoryCv(item);
                          setActiveTab('view-cv');
                        }}
                        className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-extrabold transition-all duration-150 flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <span>👁️</span> <span>{lang === 'ar' ? 'عرض' : 'View'}</span>
                      </button>
                      <button
                        onClick={() => printHistoryItem(item)}
                        className="flex-1 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-extrabold transition-all duration-150 flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <span>📥</span> <span>{lang === 'ar' ? 'تحميل' : 'Download'}</span>
                      </button>
                      <button
                        onClick={() => {
                          loadHistoryItem(item);
                          setActiveTab('main');
                          showToast(
                            lang === 'ar' ? 'تم تحميل بيانات السيرة للتعديل في المحرر!' : 'Successfully loaded CV details for editing!',
                            'success'
                          );
                        }}
                        className="py-2 px-3 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-black transition-all duration-150 flex items-center justify-center cursor-pointer"
                        title={lang === 'ar' ? 'تعديل السيرة' : 'Edit resume'}
                      >
                        <span>✏️</span>
                      </button>
                      <button
                        onClick={(e) => deleteHistoryItem(item.id, e)}
                        className="py-2 px-3 bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 rounded-xl text-xs font-extrabold transition-all duration-150 flex items-center justify-center cursor-pointer"
                        title={lang === 'ar' ? 'حذف نهائي' : 'Delete Perm'}
                      >
                        <span>🗑️</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Recharge Balance Tab as requested */}
        {activeTab === 'recharge' && (
          <div className="bg-white border-4 border-slate-900 rounded-3xl p-6 md:p-8 shadow-2xl space-y-6 animate-in fade-in slide-in-from-bottom-5 duration-300 max-w-lg mx-auto text-right">
            <div className="flex justify-between items-center border-b border-slate-150 pb-4 flex-row-reverse">
              <div>
                <h2 className="font-black text-lg text-slate-950 Cairo leading-tight">
                  {lang === 'ar' ? '💳 شحن وتفعيل الرصيد المباشر' : '💳 Account Credit Refill Portal'}
                </h2>
                <p className="text-[10px] text-slate-500 mt-1">
                  {lang === 'ar' ? 'تفعيل فوري لكامل مساحة العمل' : 'Instant activation for your workspace'}
                </p>
              </div>
              <button
                onClick={() => {
                  setActiveTab('main');
                  setRechargeSuccess(false);
                }}
                className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-[10px] font-bold transition flex items-center gap-1 cursor-pointer"
              >
                <span>⬅️</span>
                <span>{lang === 'ar' ? 'المحرر' : 'Back'}</span>
              </button>
            </div>

            {rechargeSuccess ? (
              <div className="text-center py-6 space-y-4 animate-in zoom-in-95 duration-150">
                <div className="w-16 h-16 bg-emerald-100 text-emerald-800 rounded-full flex items-center justify-center text-3xl mx-auto animate-bounce">
                  ✅
                </div>
                <div>
                  <h3 className="font-black text-xl text-slate-900">
                    {lang === 'ar' ? 'تم الشحن بنجاح!' : 'Recharged Successfully!'}
                  </h3>
                  <p className="text-xs text-slate-500 mt-2 leading-relaxed">
                    {lang === 'ar' 
                      ? 'تم تفعيل العرض بنجاج بمبلغ ألف جنيه! الرصيد المضاف (CV + محاولة مجانية) متاح الآن للاستعمال وسيرتك جاهزة للطباعة والطلب.' 
                      : 'Promo activated successfully and instant credits have been added.'}
                  </p>
                </div>
                <div className="bg-emerald-50 border border-emerald-100 p-3 rounded-2xl max-w-xs mx-auto">
                  <p className="text-xs font-bold text-emerald-950">
                    {lang === 'ar' ? `رصيدك الحالي: ${tokens} من المحاولات` : `Current balance: ${tokens} attempts`}
                  </p>
                </div>
                <button
                  onClick={() => {
                    setRechargeSuccess(false);
                    setRechargeInput('');
                    setActiveTab('main');
                  }}
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black shadow transition duration-150 cursor-pointer"
                >
                  {lang === 'ar' ? 'موافق والذهاب للمحرر' : 'Great, return to Editor'}
                </button>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 text-right space-y-3">
                  <h3 className="font-black text-xs text-slate-950 flex items-center justify-start gap-2 flex-row-reverse">
                    <span>📢</span>
                    <span>اشحن رصيد لكي تتمكن من استخدام المنصة</span>
                  </h3>
                  
                  <div className="bg-red-50 text-red-700 text-[10px] font-black p-2.5 rounded-xl border border-red-100 leading-snug">
                    العرض بـ الف جنية يحصل على cv و محاولة اخرى مجاني هدية
                  </div>

                  <div className="bg-white p-3 rounded-xl border border-slate-150 text-[10px] text-slate-700 space-y-2 text-right">
                    <div className="flex justify-between items-center border-b border-slate-100 pb-1 flex-row-reverse">
                      <span className="font-bold text-slate-800">طريقة الشحن:</span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText('3693748');
                          showToast(lang === 'ar' ? 'تم نسخ الرقم بنجاح!' : 'Account copied!', 'success');
                        }}
                        className="text-[9px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-150 font-black hover:bg-emerald-100 cursor-pointer"
                      >
                        نسخ رقم الحساب
                      </button>
                    </div>
                    <p className="leading-relaxed">
                      انسخ رقم الحساب بنكك و الرقم هو <span className="font-black text-emerald-800 text-xs font-mono select-all">3693748</span> و اسم صاحب الحساب هو <span className="font-black text-slate-900 border-b border-slate-300">عبد الجليل احمد سلمان</span>
                    </p>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="space-y-2">
                    <label className="block text-[9px] font-black text-slate-500 uppercase tracking-wider text-center">
                      كتابة اخر اربعة ارقام من رقم العملية
                    </label>
                    <input
                      type="text"
                      maxLength={4}
                      value={rechargeInput}
                      onChange={(e) => setRechargeInput(e.target.value.replace(/\D/g, ''))}
                      placeholder="مثال: 1234"
                      className="w-full text-center px-4 py-3 bg-slate-50 border-2 border-slate-200 focus:border-slate-850 rounded-xl text-xs outline-none transition font-extrabold font-mono"
                    />
                  </div>

                  {/* Mandatory Payment Notification (إرفاق الأشعار) as requested */}
                  <div className="space-y-2 text-right">
                    <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest text-right">
                      إرفاق إشعار الدفع (خطوة إجبارية) 📎
                    </label>
                    <input
                      type="file"
                      ref={rechargeFileRef}
                      accept="image/*"
                      onChange={handleRechargeReceiptUpload}
                      className="hidden"
                    />
                    
                    {rechargeReceipt ? (
                      <div className="border-2 border-emerald-500 bg-emerald-50/50 p-4 rounded-xl flex flex-col items-center justify-center gap-3 animate-in fade-in duration-200">
                        <div className="flex items-center gap-2 flex-row-reverse text-emerald-950">
                          <span className="text-base">📸</span>
                          <span className="text-xs font-bold truncate max-w-[200px]" title={rechargeReceiptName}>
                            {rechargeReceiptName || 'إشعار الدفع المرفق'}
                          </span>
                        </div>
                        <img 
                          src={rechargeReceipt} 
                          alt="Receipt preview" 
                          className="h-28 object-contain rounded border border-emerald-250 shadow-sm bg-white"
                        />
                        <button
                          type="button"
                          onClick={() => rechargeFileRef.current?.click()}
                          className="text-[10px] font-black text-emerald-800 hover:text-emerald-950 underline px-2 py-1 cursor-pointer"
                        >
                          تغيير الإشعار المرفق
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => rechargeFileRef.current?.click()}
                        className="w-full py-5 border-2 border-dashed border-slate-300 hover:border-slate-800 bg-slate-50/50 hover:bg-slate-50 rounded-xl flex flex-col items-center justify-center gap-2 transition duration-150 cursor-pointer text-slate-600"
                      >
                        <span className="text-2xl text-slate-400">📤</span>
                        <span className="text-xs font-black">اضغط هنا لإرفاق لقطة شاشة لإشعار الدفع</span>
                        <span className="text-[9px] text-slate-400">يدعم صيغ الصور المختلفة، وبحجم يصل إلى 4 ميغابايت</span>
                      </button>
                    )}
                  </div>
                </div>

                {rechargeErrorMsg && (
                  <div className="bg-red-50 text-red-900 border-2 border-red-200 p-3.5 rounded-xl text-xs font-bold text-right leading-relaxed animate-in shake duration-200">
                    <p className="font-extrabold text-[#991b1b] mb-1 flex items-center justify-end gap-1 flex-row">
                      <span>⚠️ فشل الاشتراك والتحقق المالي</span>
                    </p>
                    <p className="text-slate-700">{rechargeErrorMsg}</p>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleRechargeVerify}
                  disabled={rechargeVerifying}
                  className={`w-full py-3.5 text-white rounded-xl text-xs font-black transition shadow-md flex items-center justify-center gap-2 cursor-pointer ${
                    rechargeVerifying 
                      ? 'bg-slate-500 hover:bg-slate-500 cursor-not-allowed opacity-80' 
                      : 'bg-emerald-600 hover:bg-emerald-750'
                  }`}
                >
                  {rechargeVerifying ? (
                    <>
                      <span className="animate-spin text-base">⏳</span>
                      <span>جاري مطابقة الإشعار وقراءة بيانات الدفع بالذكاء الاصطناعي...</span>
                    </>
                  ) : (
                    <span>شحن الرصيد والتحقق</span>
                  )}
                </button>
              </div>
            )}
          </div>
        )}

        {/* View Selected Saved item from Registry */}
        {activeTab === 'view-cv' && selectedHistoryCv && (
          <div className="space-y-6 text-right">
            <div className="bg-white border-2 border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row justify-between items-center gap-4 shadow-sm flex-row-reverse">
              <div className="text-right space-y-1">
                <div className="flex items-center gap-2 flex-row-reverse">
                  <span className="flex h-2.5 w-2.5 rounded-full bg-emerald-500 ring-4 ring-emerald-100"></span>
                  <h4 className="font-black text-sm text-slate-1000 tracking-tight">
                    {lang === 'ar' ? `معاينة السيرة الذاتية لـ ${selectedHistoryCv.name} 👀` : `Viewing History Item: ${selectedHistoryCv.name}`}
                  </h4>
                </div>
                <p className="text-[10px] text-slate-500">
                  {lang === 'ar'
                    ? `تاريخ الحفظ: ${selectedHistoryCv.timestamp}`
                    : `Saved Timestamp: ${selectedHistoryCv.timestamp}`}
                </p>
              </div>

              <div className="flex flex-wrap gap-2.5 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('history');
                  }}
                  className="px-4 py-2 border border-slate-250 text-slate-700 hover:bg-slate-50 text-xs font-bold rounded-xl transition cursor-pointer"
                >
                  {lang === 'ar' ? 'الرجوع ومسح المعاينة' : 'Back to Archive'}
                </button>

                <button
                  type="button"
                  onClick={() => printHistoryItem(selectedHistoryCv)}
                  className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-black rounded-xl flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <Download size={14} />
                  <span>{currentTranslation.downloadPDF}</span>
                </button>
              </div>
            </div>

            {/* Print layout aspect-portrait container */}
            <div className="bg-[#525659] p-4 sm:p-10 rounded-3xl border border-slate-600 shadow-2xl flex justify-center items-center overflow-x-auto select-none">
              <ExamTemplate lang={selectedHistoryCv.cvLang} data={selectedHistoryCv.data} />
            </div>
          </div>
        )}

      </main>

      {/* Corporate Professional Footer (No Print) */}
      <footer className="bg-white border-t border-slate-200 py-6 mt-12 no-print">
        <div className="max-w-7xl mx-auto px-4 flex flex-col md:flex-row justify-between items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="text-xl">📄</span>
            <span className="font-extrabold text-slate-800 text-sm Cairo">{currentTranslation.title}</span>
          </div>
          <div className="text-xs text-slate-500 text-center">
            <p>{currentTranslation.adminText}</p>
            <p className="mt-1">© {new Date().getFullYear()} Maktabaty. All rights reserved.</p>
          </div>
          <div className="text-xs text-slate-500 text-center md:text-right">
            <span className="font-semibold">{currentTranslation.contactSupport}:</span>
            <p className="mt-0.5 font-mono text-emerald-700 hover:underline cursor-pointer">zayedslman44@gmail.com</p>
          </div>
        </div>
      </footer>

      {/* Embedded CSS in order to override margins and handle system-native layout breaks perfectly during direct browser prints */}
      <style>{`
        @media print {
          @page {
            size: A4;
            margin: 0;
          }
          body {
            background: white !important;
            padding: 0 !important;
            margin: 0 !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            color-scheme: light !important;
          }
          .no-print {
            display: none !important;
          }
          .word-document {
            box-shadow: none !important;
            border: none !important;
            padding: 14mm !important;
            margin: 0 !important;
            width: 210mm !important;
            height: 297mm !important;
            page-break-after: avoid !important;
            page-break-before: avoid !important;
            page-break-inside: avoid !important;
            box-sizing: border-box !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
        }
      `}</style>

      {/* Onboarding Sequential Overlay Cards with Backdrop Blur and Square Design */}
      {onboardingStep < 4 && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 z-50 no-print">
          <div className="bg-white border-4 border-slate-900 text-slate-900 rounded-3xl p-6 md:p-8 w-full max-w-sm flex flex-col justify-between aspect-square shadow-2xl relative animate-in zoom-in-95 duration-200">
            
            {/* Header info / Branding */}
            <div className="text-center">
              <span className="text-[10px] bg-emerald-50 text-emerald-800 font-extrabold px-3 py-1 rounded-full border border-emerald-150 tracking-wider">
                {lang === 'ar' ? 'بوابة التفعيل والترقية 📄' : 'Activation Portal v3.5 📄'}
              </span>
            </div>

            {/* Content phases depending on onboardingStep */}
            {onboardingStep === 0 && (
              <div className="flex-1 flex flex-col justify-center space-y-3">
                <div className="space-y-1 text-center">
                  <h3 className="font-black text-lg text-slate-900 Cairo leading-tight">
                    قم بإنشاء حساب
                  </h3>
                  <p className="text-[10px] text-slate-500 font-bold">
                    {lang === 'ar' ? 'سجل بريدك الإلكتروني للبدء فوراً وحفظ سجل أعمالك سحابياً' : 'Register your email to begin securely on the cloud'}
                  </p>
                </div>
                
                <div>
                  <input
                    type="email"
                    value={onboardingEmail}
                    onChange={(e) => setOnboardingEmail(e.target.value)}
                    placeholder={lang === 'ar' ? 'أدخل بريدك الإلكتروني هنا...' : 'Enter your email...'}
                    className="w-full text-center px-4 py-2.5 bg-slate-50 border-2 border-slate-200 focus:border-slate-800 rounded-xl text-xs outline-none transition font-semibold"
                  />
                </div>

                <button
                  type="button"
                  onClick={async () => {
                    if (!onboardingEmail || !onboardingEmail.includes('@')) {
                      showToast(
                        lang === 'ar' ? 'يرجى إدخال بريد إلكتروني صالح للمتابعة!' : 'Please enter a valid email address first.',
                        'error'
                      );
                      return;
                    }
                    
                    try {
                      // 1. Sign in Anonymously with Firebase Auth so they have a real cloud UID
                      const userCredential = await signInAnonymously(auth);
                      const uid = userCredential.user.uid;
                      
                      // 2. Provision their user profile securely inside Firestore
                      const userRef = doc(db, 'users', uid);
                      await setDoc(userRef, {
                        id: uid,
                        name: onboardingEmail.split('@')[0],
                        email: onboardingEmail,
                        tokens: 5,
                        isSubscribed: false,
                        daily_generation_count: 0,
                        created_at: new Date().toISOString()
                      });
                      
                      setTokens(5);
                      setOnboardingStep(1);
                    } catch (err: any) {
                      console.error("Firebase registration failure:", err);
                      // Fallback gracefully so manual sandbox continues if cloud fails
                      setOnboardingStep(1);
                    }
                  }}
                  className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-black transition cursor-pointer shadow-md"
                >
                  {lang === 'ar' ? 'متابعة البريد وحفظ البيانات سحابياً ☁️' : 'Register & Save to Cloud ☁️'}
                </button>

                {/* Secure, interactive Google Auth option */}
                <div className="relative flex py-1 items-center">
                  <div className="flex-grow border-t border-slate-200"></div>
                  <span className="flex-shrink mx-2 text-[8px] text-slate-400 font-extrabold tracking-wider">{lang === 'ar' ? 'أو تسجيل دخول ذكي' : 'OR SMART SIGN IN'}</span>
                  <div className="flex-grow border-t border-slate-200"></div>
                </div>

                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const provider = new GoogleAuthProvider();
                      await signInWithPopup(auth, provider);
                      showToast(
                        lang === 'ar' ? 'تم تسجيل الدخول السحابي بـ Google بنجاح 🎉' : 'Signed in with Google successfully 🎉',
                        'success'
                      );
                      // onAuthStateChanged in the hook will automatically set tokens and skip onboarding
                    } catch (googleErr: any) {
                      console.error("Google Auth popup rejected/failed:", googleErr);
                      showToast(
                        lang === 'ar' ? 'فشل تسجيل الدخول التلقائي. يرجى المتابعة يدوياً عبر البريد.' : 'Google Authentication was closed or failed.',
                        'error'
                      );
                    }
                  }}
                  className="w-full py-2 border border-slate-200 hover:border-slate-850 bg-white hover:bg-slate-50 rounded-xl text-[10px] font-black text-slate-700 flex items-center justify-center gap-1.5 transition cursor-pointer shadow-xs"
                >
                  <span className="text-sm">🌐</span>
                  <span>{lang === 'ar' ? 'تسجيل دخول سريع بـ Google' : 'Fast Log in with Google'}</span>
                </button>
              </div>
            )}

            {onboardingStep === 1 && (
              <div className="flex-1 flex flex-col justify-center space-y-4">
                <div className="flex justify-center">
                  <div className="w-14 h-14 bg-emerald-100 text-emerald-800 rounded-full flex items-center justify-center text-2xl animate-bounce">
                    🎉
                  </div>
                </div>
                <div className="space-y-1 text-center">
                  <h3 className="font-black text-xl text-emerald-600 Cairo leading-tight">
                    تم إنشاء حساب
                  </h3>
                  <p className="text-[11px] text-slate-500 font-medium">
                    {lang === 'ar' ? 'تم تجهيز مساحة معلوماتك السحابية بنجاح!' : 'Your secure cloud profile namespace has been bootstrapped!'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setOnboardingStep(2);
                  }}
                  className="w-full py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-black transition cursor-pointer shadow-md"
                >
                  {lang === 'ar' ? 'الذهاب لتفعيل الرصيد' : 'Proceed to Credit Activation'}
                </button>
              </div>
            )}

            {onboardingStep === 2 && (
              <div className="flex-1 flex flex-col justify-between py-1 space-y-2">
                <div className="space-y-1 text-center">
                  <h3 className="font-black text-xs text-slate-900 Cairo leading-tight flex items-center justify-center gap-1">
                    <span>💳</span>
                    <span>اشحن رصيد لكي تتمكن من استخدام المنصة</span>
                  </h3>
                  
                  <div className="bg-red-50 text-red-700 text-[10px] font-black p-1 rounded-xl border border-red-100 leading-snug">
                    العرض بـ الف جنية يحصل على cv و محاولة اخرى مجاني هدية
                  </div>

                  {/* Payment Info details instructions */}
                  <div className="bg-slate-50 p-1.5 rounded-xl border border-slate-150 text-[9px] text-slate-700 space-y-0.5 relative text-right">
                    <p className="font-bold border-b border-slate-200 pb-0.5 text-slate-800 flex justify-between items-center">
                      <span>طريقة الشحن:</span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText('3693748');
                          showToast(lang === 'ar' ? 'تم نسخ رقم الحساب بنجاح!' : 'Account number copied!', 'success');
                        }}
                        className="text-[8px] text-emerald-700 bg-emerald-50 px-1 py-0.5 rounded border border-emerald-150 font-bold hover:bg-emerald-100"
                      >
                        نسخ الرقم
                      </button>
                    </p>
                    <p className="text-[9px] leading-relaxed">انسخ رقم الحساب بنكك و الرقم هو <span className="font-extrabold font-mono text-emerald-800">3693748</span> و اسم صاحب الحساب هو <span className="font-black text-slate-805 text-[9px]">عبد الجليل احمد سلمان</span></p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="space-y-0.5">
                    <label className="block text-[8px] font-black text-slate-500 uppercase tracking-wider text-center">
                      كتابة اخر اربعة ارقام من رقم العملية
                    </label>
                    <input
                      type="text"
                      maxLength={4}
                      value={onboardingTxNo}
                      onChange={(e) => setOnboardingTxNo(e.target.value.replace(/\D/g, ''))}
                      placeholder="الأرقام الـ 4 الأخيرة"
                      className="w-full text-center px-4 py-1.5 bg-slate-50 border border-slate-250 focus:border-slate-800 rounded-xl text-xs outline-none transition font-semibold font-mono"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={async () => {
                      if (!onboardingTxNo || onboardingTxNo.length < 4) {
                        showToast(
                          lang === 'ar' ? 'يرجى إدخال آخر 4 أرقام من رقم العملية للشحن!' : 'Please enter the exact remaining 4 digits of the process transaction.',
                          'error'
                        );
                        return;
                      }

                      // 1. Transaction Deduplication Check
                      if (auth.currentUser) {
                        try {
                          const txDocRef = doc(db, 'transactions', onboardingTxNo);
                          const txDocSnap = await getDoc(txDocRef);
                          if (txDocSnap.exists()) {
                            showToast(
                              lang === 'ar' ? 'فشل الشحن! رقم العملية هذا مستخدم مسبقاً.' : 'Subscription failed! This code is already used.',
                              'error'
                            );
                            return;
                          }
                        } catch (err: any) {
                          console.error("Firestore checking duplicated Tx failed:", err);
                        }
                      }

                      // 2. Write Transaction Log as verified
                      if (auth.currentUser) {
                        try {
                          await setDoc(doc(db, 'transactions', onboardingTxNo), {
                            id: onboardingTxNo,
                            usedBy: auth.currentUser.uid,
                            createdAt: new Date().toISOString()
                          });
                        } catch (err: any) {
                          console.error("Logging transaction log failed:", err);
                        }
                      }

                      // Success path! Add 2 tokens (1 CV generation query attempt + another free attempt gift!)
                      const nextTk = tokens + 2;
                      await syncTokens(nextTk);
                      setOnboardingStep(3);
                    }}
                    className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black transition cursor-pointer shadow-md"
                  >
                    شحن
                  </button>
                </div>
              </div>
            )}

            {onboardingStep === 3 && (
              <div className="flex-1 flex flex-col justify-center space-y-4">
                <div className="flex justify-center">
                  <div className="w-14 h-14 bg-emerald-100 text-emerald-800 rounded-full flex items-center justify-center text-2xl animate-bounce">
                    ✅
                  </div>
                </div>
                <div className="space-y-1 text-center">
                  <h3 className="font-black text-xl text-slate-900 Cairo leading-tight">
                    تم الشحن
                  </h3>
                  <p className="text-[11px] text-slate-500 font-medium leading-relaxed">
                    تم تفعيل العرض بنجاح وبدء تسليم رصيد الهدايا الفوري (CV + محاولة مجانية).
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    localStorage.setItem('onboarding_completed', 'true');
                    setOnboardingStep(4); // Unlock
                    showToast(
                      lang === 'ar' ? 'تم إلغاء قفل المنصة بنجاح! طاب يومك.' : 'Dashboard access authorization decrypted successfully! Have a great day.',
                      'success'
                    );
                  }}
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black transition cursor-pointer shadow-md"
                >
                  {lang === 'ar' ? 'موافق وبدء التشغيل' : 'Let\'s start creating'}
                </button>
              </div>
            )}

            {/* Footer step status dots indicators */}
            <div className="flex justify-center items-center gap-1.5 pt-2 border-t border-slate-100">
              {[0, 1, 2, 3].map((s) => (
                <span
                  key={s}
                  className={`w-2 h-2 rounded-full transition-all duration-300 ${
                    onboardingStep === s ? 'bg-slate-900 scale-125' : 'bg-slate-200'
                  }`}
                />
              ))}
            </div>

          </div>
        </div>
      )}

      {/* Absolute Bulletproof Print Area Clone for window.print() */}
      <div className="hidden print:block print:w-[210mm] print:min-h-[297mm] print:bg-white print:p-0 print:m-0">
        <ExamTemplate lang={cvLang} data={cvData} />
      </div>

    </div>
  );
}
