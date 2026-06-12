import { Language, CVData } from '../types';

interface ExamTemplateProps {
  lang: Language;
  data: CVData;
}

export default function ExamTemplate({ lang, data }: ExamTemplateProps) {
  // Guard clause if data is empty or loading
  if (!data || !data.fullName) {
    return (
      <div className="h-64 flex flex-col items-center justify-center p-8 bg-white rounded-2xl border border-dashed border-slate-300 text-slate-400 text-sm italic">
        <span className="text-4xl mb-2">📄</span>
        {lang === 'ar' 
          ? 'بانتظار الضغط على توليد السيرة الذاتية لمعاينة التصميم...' 
          : 'Waiting for CV Generation to fetch preview...'}
      </div>
    );
  }

  const isAr = lang === 'ar';
  const textLeft = isAr ? 'text-right' : 'text-left';
  const dirClass = isAr ? 'rtl' : 'ltr';

  return (
    <div 
      id="printable-cv-area"
      className="word-document mx-auto w-full max-w-[210mm] min-h-[297mm] bg-white border border-slate-200 shadow-lg p-10 md:p-14 text-slate-900 flex flex-col justify-between select-text transition-all duration-300"
      style={{ direction: dirClass }}
    >
      <div className="space-y-6">
        
        {/* Elegant CV Header with Optional Portrait */}
        <div className="border-b-2 border-slate-800 pb-6">
          <div className={`flex flex-col sm:flex-row items-center justify-between gap-6 ${isAr ? 'sm:flex-row-reverse' : ''}`}>
            
            {/* Informational Details */}
            <div className={`flex-1 text-center sm:text-start ${textLeft} space-y-2`}>
              <h1 className="text-3xl md:text-4xl font-black text-slate-900 tracking-tight uppercase Cairo leading-tight">
                {data.fullName}
              </h1>
              <p className="text-xs md:text-sm font-semibold text-emerald-700 tracking-wide">
                {isAr ? 'أخصائي مهني معتمد' : 'Certified Professional Specialist'}
              </p>
              
              <div className={`pt-2 flex flex-wrap justify-center sm:justify-start gap-x-4 gap-y-1.5 font-sans text-xs text-slate-600 font-medium ${isAr ? 'sm:justify-end' : ''}`}>
                {data.phone && (
                  <span className="flex items-center gap-1.5 bg-slate-50 px-2 py-1 rounded border border-slate-100">
                    <span className="font-bold text-slate-850">{isAr ? 'هاتف:' : 'Phone:'}</span> <span className="font-mono">{data.phone}</span>
                  </span>
                )}
                {data.email && (
                  <span className="flex items-center gap-1.5 bg-slate-50 px-2 py-1 rounded border border-slate-100">
                    <span className="font-bold text-slate-850">{isAr ? 'بريد إلكتروني:' : 'Email:'}</span> <span className="select-all">{data.email}</span>
                  </span>
                )}
                {data.address && (
                  <span className="flex items-center gap-1.5 bg-slate-50 px-2 py-1 rounded border border-slate-100">
                    <span className="font-bold text-slate-850">{isAr ? 'الموقع:' : 'Location:'}</span> <span>{data.address}</span>
                  </span>
                )}
              </div>
            </div>

            {/* Optional Photo Container */}
            {data.photo && (
              <div className="shrink-0">
                <img 
                  src={data.photo} 
                  alt={data.fullName}
                  referrerPolicy="no-referrer"
                  className="w-32 h-32 md:w-36 md:h-36 object-cover rounded-2xl border-4 border-slate-100 shadow-md bg-slate-50"
                />
              </div>
            )}
          </div>
        </div>

        {/* Section 1: Objective */}
        {data.objective && (
          <div className={textLeft}>
            <div className="flex items-center gap-2 border-b-2 border-slate-100 pb-1.5 mb-2.5">
              <span className="text-emerald-700 font-bold">▪</span>
              <h2 className="text-sm md:text-base font-extrabold text-slate-950 tracking-wider uppercase Cairo">
                {isAr ? 'الهدف المهني والملخص' : 'Career Profile & Objective'}
              </h2>
            </div>
            <p className="text-xs md:text-sm text-slate-700 leading-relaxed text-justify whitespace-pre-line antialiased">
              {data.objective}
            </p>
          </div>
        )}

        {/* Section 2: Education */}
        {(data.education || data.school) && (
          <div className={textLeft}>
            <div className="flex items-center gap-2 border-b-2 border-slate-100 pb-1.5 mb-2.5">
              <span className="text-emerald-700 font-bold">▪</span>
              <h2 className="text-sm md:text-base font-extrabold text-slate-950 tracking-wider uppercase Cairo">
                {isAr ? 'التعليم والمؤهل الدراسي' : 'Education & Credentials'}
              </h2>
            </div>
            <div className="bg-slate-50/50 p-3.5 rounded-xl border border-slate-100 flex flex-col sm:flex-row justify-between items-start gap-2">
              <div>
                <p className="text-xs md:text-sm font-bold text-slate-900">
                  {data.education}
                </p>
                <p className="text-[11px] md:text-xs text-slate-600 font-semibold mt-0.5">
                  {data.school}
                </p>
              </div>
              <span className="text-[10px] sm:text-xs bg-emerald-50 border border-emerald-100 text-emerald-800 px-2.5 py-1 rounded-md font-bold font-mono tracking-wider">
                {isAr ? 'معتمد' : 'Accredited'}
              </span>
            </div>
          </div>
        )}

        {/* Section 3: Professional Experience */}
        {data.experience && (
          <div className={textLeft}>
            <div className="flex items-center gap-2 border-b-2 border-slate-100 pb-1.5 mb-2.5">
              <span className="text-emerald-700 font-bold">▪</span>
              <h2 className="text-sm md:text-base font-extrabold text-slate-950 tracking-wider uppercase Cairo">
                {isAr ? 'الخبرة العملية والأنشطة المهنية' : 'Professional Experience & Roles'}
              </h2>
            </div>
            <div className="text-xs md:text-sm text-slate-705 leading-relaxed text-justify whitespace-pre-line ml-1.5 pl-1">
              {data.experience}
            </div>
          </div>
        )}

        {/* Section 4: Skills */}
        {data.skills && data.skills.length > 0 && (
          <div className={textLeft}>
            <div className="flex items-center gap-2 border-b-2 border-slate-100 pb-1.5 mb-2.5">
              <span className="text-emerald-700 font-bold">▪</span>
              <h2 className="text-sm md:text-base font-extrabold text-slate-950 tracking-wider uppercase Cairo">
                {isAr ? 'المهارات والكفاءات الفنية' : 'Skills & Key Competencies'}
              </h2>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              {data.skills.map((skill, index) => (
                <span 
                  key={index}
                  className="bg-slate-50 border border-slate-200 text-[11px] md:text-xs font-bold text-slate-800 px-3 py-1.5 rounded-lg shadow-2xs hover:bg-slate-100 transition duration-150"
                >
                  {skill}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Section 5: Courses & Certifications */}
        {data.courses && data.courses.length > 0 && (
          <div className={textLeft}>
            <div className="flex items-center gap-2 border-b-2 border-slate-100 pb-1.5 mb-2.5">
              <span className="text-emerald-700 font-bold">▪</span>
              <h2 className="text-sm md:text-base font-extrabold text-slate-950 tracking-wider uppercase Cairo">
                {isAr ? 'الشهادات التدريبية والدورات' : 'Courses & Vocational Accreditations'}
              </h2>
            </div>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 list-none text-slate-700 text-xs md:text-sm pl-0">
              {data.courses.map((course, index) => (
                <li key={index} className="flex items-start gap-2 bg-slate-50/60 p-2 rounded-lg border border-slate-100 leading-relaxed font-medium">
                  <span className="text-emerald-600 mt-1 shrink-0 text-xs">✔</span>
                  <span>{course}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Two Columns Grid for Hobbies and Languages on bottom */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 border-t border-slate-100">
          
          {/* Languages column */}
          {data.languages && data.languages.length > 0 && (
            <div className={textLeft}>
              <h3 className="text-xs md:text-sm font-extrabold text-slate-800 border-b border-slate-100 pb-1 mb-2.5 uppercase tracking-wider">
                {isAr ? 'اللغات المتقنة' : 'Languages'}
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {data.languages.map((langItem, index) => (
                  <span 
                    key={index} 
                    className="bg-emerald-50 text-emerald-800 text-[10px] md:text-xs font-bold rounded-md px-2.5 py-1 border border-emerald-100"
                  >
                    {langItem}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Hobbies column */}
          {data.hobbies && data.hobbies.length > 0 && (
            <div className={textLeft}>
              <h3 className="text-xs md:text-sm font-extrabold text-slate-800 border-b border-slate-100 pb-1 mb-2.5 uppercase tracking-wider">
                {isAr ? 'الهوايات والاهتمامات الشخصية' : 'Hobbies & Interests'}
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {data.hobbies.map((hobby, index) => (
                  <span 
                    key={index} 
                    className="bg-slate-100 text-slate-700 text-[10px] md:text-xs font-semibold rounded-md px-2.5 py-1"
                  >
                    {hobby}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

      </div>

      {/* Corporate professional page footer */}
      <div className="border-t border-slate-100 pt-4 mt-12 flex justify-between items-center text-[10px] text-slate-400 font-mono tracking-wide">
        <span>{isAr ? 'مستند سيرة ذاتية رسمي معتمد للتوظيف كود مكتبتي' : 'Authorized HR-Standard Digital CV Code: MK-2026'}</span>
        <span>{isAr ? 'الصفحة ١ من ١' : 'Page 1 of 1'}</span>
      </div>
    </div>
  );
}
