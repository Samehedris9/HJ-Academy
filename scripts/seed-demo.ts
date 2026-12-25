import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadConfig, ensurePersistentDirectories } from '../server/config.ts';
import { DatabaseClient, type AcademicGrade } from '../server/db.ts';
import { hashPassword } from '../server/security.ts';

export interface SeedDemoResult {
  createdTeachers: number;
  createdStudents: number;
  createdPrograms: number;
  createdCourses: number;
  createdLessons: number;
  createdMaterials: number;
  createdExams: number;
  createdSubmissions: number;
  createdProgressRows: number;
  createdAnnouncements: number;
  generatedPassword: string | null;
}

function buildMinimalPdfBuffer(title: string): Buffer {
  const safe = title.replace(/[()\\]/g, '');
  const content = `BT /F1 14 Tf 50 750 Td (HJ Academy - ${safe}) Tj ET`;
  const lines = [
    '%PDF-1.4',
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj',
    `4 0 obj << /Length ${Buffer.byteLength(content, 'ascii')} >> stream`,
    content,
    'endstream endobj',
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
    'xref',
    '0 6',
    '0000000000 65535 f ',
    '0000000009 00000 n ',
    '0000000058 00000 n ',
    '0000000115 00000 n ',
    '0000000241 00000 n ',
    `0000000${(295 + Buffer.byteLength(content, 'ascii')).toString().padStart(3, '0')} 00000 n `,
    'trailer << /Size 6 /Root 1 0 R >>',
    'startxref',
    `${365 + Buffer.byteLength(content, 'ascii')}`,
    '%%EOF',
  ];
  return Buffer.from(lines.join('\n'), 'ascii');
}

function writePrivateMaterialFile(
  materialsDir: string,
  ext: '.pdf' | '.txt',
  content: Buffer,
): { storedFilename: string; sizeBytes: number } {
  fs.mkdirSync(materialsDir, { recursive: true, mode: 0o700 });
  const storedFilename = `${crypto.randomUUID()}${ext}`;
  const fullPath = path.join(materialsDir, storedFilename);
  fs.writeFileSync(fullPath, content, { mode: 0o600 });
  return { storedFilename, sizeBytes: content.byteLength };
}

export async function seedDemoDatabase(
  db: DatabaseClient,
  privateStorageDir: string,
  explicitPassword?: string,
): Promise<SeedDemoResult> {
  const result: SeedDemoResult = {
    createdTeachers: 0,
    createdStudents: 0,
    createdPrograms: 0,
    createdCourses: 0,
    createdLessons: 0,
    createdMaterials: 0,
    createdExams: 0,
    createdSubmissions: 0,
    createdProgressRows: 0,
    createdAnnouncements: 0,
    generatedPassword: null,
  };

  const envPassword = (explicitPassword ?? process.env.DEMO_SEED_PASSWORD ?? '').trim();
  const seedPassword =
    envPassword.length >= 10
      ? envPassword
      : `HjDemo!${crypto.randomBytes(8).toString('base64url')}`;
  if (envPassword.length < 10) {
    result.generatedPassword = seedPassword;
  }
  const passwordHash = hashPassword(seedPassword);
  const materialsDir = path.resolve(privateStorageDir, 'materials');

  // ---------- 1. Teachers ----------
  const teacherSpecs: Array<{
    username: string;
    fullName: string;
    email: string;
    titleAr: string;
    titleEn: string;
    specialty: string;
    phone: string;
    bio: string;
    grades: AcademicGrade[];
  }> = [
    {
      username: 'teacher_sameh',
      fullName: 'أ. سامح إدريس',
      email: 'teacher.sameh.demo@hjacademy.local',
      titleAr: 'مدرس أول لغة إنجليزية',
      titleEn: 'Senior English Instructor',
      specialty: 'English Grammar & Reading',
      phone: '01000001001',
      bio: 'حساب تجريبي للمعلم يمكن تعديل بياناته وصلاحياته من لوحة الإدارة.',
      grades: ['prep_1', 'prep_2', 'prep_3'],
    },
    {
      username: 'teacher_nadia',
      fullName: 'أ. نادية حسن',
      email: 'teacher.nadia.demo@hjacademy.local',
      titleAr: 'معلمة مرحلة ثانوية',
      titleEn: 'Secondary Stage Teacher',
      specialty: 'Literature & Writing Skills',
      phone: '01000001002',
      bio: 'حساب تجريبي لمعلمة المرحلة الثانوية.',
      grades: ['sec_1', 'sec_2', 'sec_3'],
    },
  ];

  const teacherIds: Record<string, number> = {};
  for (const spec of teacherSpecs) {
    const existing = db.getUserByUsername(spec.username);
    if (existing) {
      teacherIds[spec.username] = existing.id;
      continue;
    }
    const created = db.createTeacherAccount({
      username: spec.username,
      fullName: spec.fullName,
      email: spec.email,
      passwordHash,
      assignedGrades: spec.grades,
      assignedByUserId: null,
      titleAr: spec.titleAr,
      titleEn: spec.titleEn,
      specialty: spec.specialty,
      phone: spec.phone,
      bio: spec.bio,
    });
    teacherIds[spec.username] = created.id;
    result.createdTeachers += 1;
  }

  const actorTeacherId = teacherIds['teacher_sameh'] ?? null;

  // ---------- 2. Students (4 approved, 2 pending approval) ----------
  const studentSpecs: Array<{
    username: string;
    fullName: string;
    email: string;
    mobilePhone: string;
    academicGrade: AcademicGrade;
    approved: boolean;
  }> = [
    {
      username: 'student_youssef',
      fullName: 'يوسف أحمد علي',
      email: 'youssef.demo@hjacademy.local',
      mobilePhone: '01100002001',
      academicGrade: 'prep_1',
      approved: true,
    },
    {
      username: 'student_salma',
      fullName: 'سلمى محمود حسن',
      email: 'salma.demo@hjacademy.local',
      mobilePhone: '01100002002',
      academicGrade: 'prep_1',
      approved: true,
    },
    {
      username: 'student_omar',
      fullName: 'عمر خالد إبراهيم',
      email: 'omar.demo@hjacademy.local',
      mobilePhone: '01100002003',
      academicGrade: 'prep_2',
      approved: true,
    },
    {
      username: 'student_mariam',
      fullName: 'مريم طارق سعيد',
      email: 'mariam.demo@hjacademy.local',
      mobilePhone: '01100002004',
      academicGrade: 'sec_1',
      approved: true,
    },
    {
      username: 'student_pending_1',
      fullName: 'كريم وائل سمير',
      email: 'kareem.pending@hjacademy.local',
      mobilePhone: '01100002005',
      academicGrade: 'prep_3',
      approved: false,
    },
    {
      username: 'student_pending_2',
      fullName: 'نور الهدى محمد',
      email: 'nour.pending@hjacademy.local',
      mobilePhone: '01100002006',
      academicGrade: 'sec_2',
      approved: false,
    },
  ];

  const studentIds: Record<string, number> = {};
  for (const spec of studentSpecs) {
    const existing = db.getUserByUsername(spec.username);
    if (existing) {
      studentIds[spec.username] = existing.id;
      continue;
    }
    const created = db.createStudentRegistration({
      username: spec.username,
      fullName: spec.fullName,
      email: spec.email,
      passwordHash,
      mobilePhone: spec.mobilePhone,
      academicGrade: spec.academicGrade,
    });
    const now = new Date().toISOString();
    if (spec.approved) {
      db.sqlite
        .prepare(
          "UPDATE users SET email = ?, pending_email = NULL, email_verified_at = ?, must_verify_email = 0, status = 'active' WHERE id = ?",
        )
        .run(spec.email, now, created.id);
      db.sqlite
        .prepare(
          "UPDATE student_profiles SET approval_status = 'approved', reviewed_at = ? WHERE user_id = ?",
        )
        .run(now, created.id);
    } else {
      db.sqlite
        .prepare(
          "UPDATE users SET email = ?, pending_email = NULL, email_verified_at = ?, must_verify_email = 0, status = 'pending_approval' WHERE id = ?",
        )
        .run(spec.email, now, created.id);
      db.sqlite
        .prepare("UPDATE student_profiles SET approval_status = 'pending_approval' WHERE user_id = ?")
        .run(created.id);
    }
    studentIds[spec.username] = created.id;
    result.createdStudents += 1;
  }

  // ---------- 3. Programs, Courses & Lessons ----------
  const programSpecs: Array<{
    titleAr: string;
    titleEn: string;
    description: string;
    grade: AcademicGrade;
    courses: Array<{
      titleAr: string;
      titleEn: string;
      description: string;
      lessons: Array<{
        titleAr: string;
        titleEn: string;
        summary: string;
        durationMinutes: number;
        status: 'draft' | 'published';
        pdfTitle?: string;
        txtContent?: string;
        linkUrl?: string;
        linkTitleAr?: string;
        linkTitleEn?: string;
      }>;
    }>;
  }> = [
    {
      titleAr: 'برنامج الصف الأول الإعدادي — التأسيس الشامل',
      titleEn: 'Prep 1 English Foundation Program',
      description: 'قواعد أساسية، قراءة، ومحادثة يومية — بيانات تجريبية قابلة للتعديل.',
      grade: 'prep_1',
      courses: [
        {
          titleAr: 'القواعد الأساسية (Grammar)',
          titleEn: 'Core Grammar Unit',
          description: 'شرح مبسط للأزمنة الأساسية وبناء الجملة.',
          lessons: [
            {
              titleAr: 'زمن المضارع البسيط',
              titleEn: 'Present Simple Tense',
              summary: 'الاستخدام، التكوين، الكلمات الدالة، والنفي والسؤال.',
              durationMinutes: 35,
              status: 'published',
              pdfTitle: 'Present Simple Study Notes',
              linkUrl: 'https://www.bbc.co.uk/learningenglish',
              linkTitleAr: 'تمارين تفاعلية مساندة',
              linkTitleEn: 'Interactive Practice Link',
            },
            {
              titleAr: 'الضمائر والأفعال المساعدة',
              titleEn: 'Pronouns & Auxiliary Verbs',
              summary: 'ضمائر الفاعل والمفعول واستخدام verb to be و do/does.',
              durationMinutes: 30,
              status: 'published',
              txtContent: 'HJ Academy Demo Notes:\n- Subject pronouns: I, You, He, She, It, We, They\n- Verb to be: am / is / are\n',
            },
            {
              titleAr: 'زمن الماضي البسيط',
              titleEn: 'Past Simple Tense',
              summary: 'الأفعال المنتظمة وغير المنتظمة وتكوين السؤال.',
              durationMinutes: 40,
              status: 'published',
              pdfTitle: 'Past Simple Summary',
            },
          ],
        },
        {
          titleAr: 'القراءة والاستيعاب',
          titleEn: 'Reading & Vocabulary',
          description: 'قطع فهم تدريجية ومفردات الحياة اليومية.',
          lessons: [
            {
              titleAr: 'الحياة اليومية والمدرسة',
              titleEn: 'Daily Routines & School Life',
              summary: 'مفردات أساسية وقطعة قراءة مع أسئلة فهم.',
              durationMinutes: 25,
              status: 'published',
            },
            {
              titleAr: 'وصف العائلة والأصدقاء (مسودة)',
              titleEn: 'Describing Family & Friends (Draft)',
              summary: 'درس قيد الإعداد قبل النشر للطلاب.',
              durationMinutes: 25,
              status: 'draft',
            },
          ],
        },
      ],
    },
    {
      titleAr: 'برنامج الصف الثاني الإعدادي',
      titleEn: 'Prep 2 Intermediate English Program',
      description: 'مراجعة القواعد المتوسطة وتطوير مهارات الكتابة.',
      grade: 'prep_2',
      courses: [
        {
          titleAr: 'الأزمنة المستمرة والتامة',
          titleEn: 'Continuous & Perfect Tenses',
          description: 'المقارنة بين الماضي المستمر والمضارع التام.',
          lessons: [
            {
              titleAr: 'المضارع المستمر مقابل البسيط',
              titleEn: 'Present Continuous vs Simple',
              summary: 'الفرق في المعنى وكلمات الإشارة.',
              durationMinutes: 35,
              status: 'published',
              pdfTitle: 'Prep 2 Tenses Guide',
            },
            {
              titleAr: 'المضارع التام (Present Perfect)',
              titleEn: 'Present Perfect Introduction',
              summary: 'استخدام since / for / already / yet.',
              durationMinutes: 40,
              status: 'published',
            },
          ],
        },
      ],
    },
    {
      titleAr: 'برنامج الصف الأول الثانوي',
      titleEn: 'Sec 1 Academic English Program',
      description: 'مهارات القراءة النقدية والكتابة الأكاديمية للصف الأول الثانوي.',
      grade: 'sec_1',
      courses: [
        {
          titleAr: 'المهارات الأكاديمية والمقال',
          titleEn: 'Academic Reading & Essay Writing',
          description: 'كيفية بناء فقرة ومقال متماسك.',
          lessons: [
            {
              titleAr: 'بناء الفقرة الأكاديمية',
              titleEn: 'Paragraph Structure',
              summary: 'Topic sentence, supporting details, and concluding sentence.',
              durationMinutes: 45,
              status: 'published',
              pdfTitle: 'Academic Writing Sheet',
            },
            {
              titleAr: 'المبني للمجهول (Passive Voice)',
              titleEn: 'Passive Voice Mastery',
              summary: 'التحويل من المبني للمعلوم للمجهول في الأزمنة المختلفة.',
              durationMinutes: 40,
              status: 'published',
            },
          ],
        },
      ],
    },
    {
      titleAr: 'برنامج الصف الثاني الثانوي',
      titleEn: 'Sec 2 Advanced English Program',
      description: 'تحليل النصوص وتقنيات الترجمة — قابل للتعديل.',
      grade: 'sec_2',
      courses: [
        {
          titleAr: 'الترجمة ومهارات الفهم',
          titleEn: 'Translation & Comprehension',
          description: 'أساسيات الترجمة الدقيقة بين العربية والإنجليزية.',
          lessons: [
            {
              titleAr: 'مقدمة في الترجمة الأكاديمية',
              titleEn: 'Introduction to Academic Translation',
              summary: 'تجنب الترجمة الحرفية واختيار المعنى السياقي.',
              durationMinutes: 35,
              status: 'published',
            },
          ],
        },
      ],
    },
  ];

  const existingPrograms = db.listPrograms({});
  const courseIdByTitleEn: Record<string, number> = {};
  const lessonIdsByGrade: Record<string, number[]> = {};

  for (const pSpec of programSpecs) {
    let prog = existingPrograms.find((p) => p.title_en === pSpec.titleEn);
    if (!prog) {
      prog = db.createProgram({
        titleAr: pSpec.titleAr,
        titleEn: pSpec.titleEn,
        description: pSpec.description,
        academicGrade: pSpec.grade,
        status: 'published',
        createdByUserId: actorTeacherId,
      });
      result.createdPrograms += 1;
    }

    const existingCourses = db.listCoursesByProgram(prog.id);
    for (const cSpec of pSpec.courses) {
      let course = existingCourses.find((c) => c.title_en === cSpec.titleEn);
      if (!course) {
        course = db.createCourse({
          programId: prog.id,
          titleAr: cSpec.titleAr,
          titleEn: cSpec.titleEn,
          description: cSpec.description,
          academicGrade: pSpec.grade,
          status: 'published',
          createdByUserId: actorTeacherId,
        });
        result.createdCourses += 1;
      }
      courseIdByTitleEn[cSpec.titleEn] = course.id;

      const existingLessons = db.listLessonsByCourse(course.id);
      for (const lSpec of cSpec.lessons) {
        let lesson = existingLessons.find((l) => l.title_en === lSpec.titleEn);
        if (!lesson) {
          lesson = db.createLesson({
            courseId: course.id,
            titleAr: lSpec.titleAr,
            titleEn: lSpec.titleEn,
            summary: lSpec.summary,
            durationMinutes: lSpec.durationMinutes,
            status: lSpec.status,
            createdByUserId: actorTeacherId,
          });
          result.createdLessons += 1;
        }
        if (lesson.status === 'published') {
          lessonIdsByGrade[pSpec.grade] = lessonIdsByGrade[pSpec.grade] ?? [];
          lessonIdsByGrade[pSpec.grade].push(lesson.id);
        }

        const existingMats = db.listMaterialsByLesson(lesson.id, false);
        if (lSpec.pdfTitle && !existingMats.some((m) => m.title_en === lSpec.pdfTitle)) {
          const pdf = buildMinimalPdfBuffer(lSpec.pdfTitle);
          const stored = writePrivateMaterialFile(materialsDir, '.pdf', pdf);
          db.createMaterial({
            lessonId: lesson.id,
            titleAr: `ملخص PDF: ${lSpec.titleAr}`,
            titleEn: lSpec.pdfTitle,
            materialType: 'document',
            sourceKind: 'upload',
            originalFilename: `${lSpec.pdfTitle.toLowerCase().replace(/\s+/g, '_')}.pdf`,
            storedFilename: stored.storedFilename,
            mimeType: 'application/pdf',
            sizeBytes: stored.sizeBytes,
            status: 'published',
            createdByUserId: actorTeacherId,
          });
          result.createdMaterials += 1;
        }
        if (lSpec.txtContent && !existingMats.some((m) => m.material_type === 'document' && m.mime_type?.startsWith('text/plain'))) {
          const buf = Buffer.from(lSpec.txtContent, 'utf8');
          const stored = writePrivateMaterialFile(materialsDir, '.txt', buf);
          db.createMaterial({
            lessonId: lesson.id,
            titleAr: `ملاحظات سريعة: ${lSpec.titleAr}`,
            titleEn: `Quick Notes: ${lSpec.titleEn}`,
            materialType: 'document',
            sourceKind: 'upload',
            originalFilename: 'quick_notes.txt',
            storedFilename: stored.storedFilename,
            mimeType: 'text/plain; charset=utf-8',
            sizeBytes: stored.sizeBytes,
            status: 'published',
            createdByUserId: actorTeacherId,
          });
          result.createdMaterials += 1;
        }
        if (lSpec.linkUrl && lSpec.linkTitleEn && !existingMats.some((m) => m.title_en === lSpec.linkTitleEn)) {
          db.createMaterial({
            lessonId: lesson.id,
            titleAr: lSpec.linkTitleAr ?? lSpec.linkTitleEn,
            titleEn: lSpec.linkTitleEn,
            materialType: 'link',
            sourceKind: 'external_url',
            externalUrl: lSpec.linkUrl,
            status: 'published',
            createdByUserId: actorTeacherId,
          });
          result.createdMaterials += 1;
        }
      }
    }
  }

  // ---------- 4. Lesson Progress (realistic %) ----------
  const progressPlan: Array<{ username: string; grade: AcademicGrade; take: number }> = [
    { username: 'student_youssef', grade: 'prep_1', take: 3 },
    { username: 'student_salma', grade: 'prep_1', take: 2 },
    { username: 'student_omar', grade: 'prep_2', take: 1 },
    { username: 'student_mariam', grade: 'sec_1', take: 2 },
  ];
  for (const plan of progressPlan) {
    const uid = studentIds[plan.username];
    const lessonIds = (lessonIdsByGrade[plan.grade] ?? []).slice(0, plan.take);
    if (!uid) continue;
    for (const lid of lessonIds) {
      const exists = db.sqlite
        .prepare('SELECT 1 FROM lesson_progress WHERE student_user_id = ? AND lesson_id = ?')
        .get(uid, lid);
      if (!exists) {
        db.setLessonProgress(uid, lid, true);
        result.createdProgressRows += 1;
      }
    }
  }

  // ---------- 5. Exams, Questions & Submissions ----------
  const existingExams = db.listExams({});
  const prep1GrammarId = courseIdByTitleEn['Core Grammar Unit'];
  const prep2CourseId = courseIdByTitleEn['Continuous & Perfect Tenses'];
  const sec1CourseId = courseIdByTitleEn['Academic Reading & Essay Writing'];

  if (prep1GrammarId && !existingExams.some((e) => e.title_en === 'Prep 1 Grammar Quiz 1')) {
    const exam = db.createExam({
      courseId: prep1GrammarId,
      academicGrade: 'prep_1',
      titleAr: 'اختبار القواعد الأول — الصف الأول الإعدادي',
      titleEn: 'Prep 1 Grammar Quiz 1',
      instructions: 'أجب عن جميع الأسئلة. هذا اختبار تجريبي يمكنك تعديل أسئلته ودرجاته.',
      scheduledAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 2).toISOString(),
      durationMinutes: 25,
      maxScore: 20,
      passScore: 12,
      showAnswersAfterGrading: true,
      status: 'scheduled',
      createdByUserId: actorTeacherId,
    });
    const q1 = db.createExamQuestion({
      examId: exam.id,
      questionType: 'mcq',
      promptAr: 'اختر الشكل الصحيح: She ____ to school every morning.',
      promptEn: 'Choose the correct form: She ____ to school every morning.',
      optionsJson: JSON.stringify(['go', 'goes', 'going', 'gone']),
      correctOptionIndex: 1,
      correctBoolean: null,
      correctAnswerText: null,
      points: 5,
    });
    const q2 = db.createExamQuestion({
      examId: exam.id,
      questionType: 'true_false',
      promptAr: 'نستخدم do مع الفاعل المفرد He/She في المضارع البسيط.',
      promptEn: 'We use "do" with singular subjects He/She in the Present Simple.',
      optionsJson: null,
      correctOptionIndex: null,
      correctBoolean: 0,
      correctAnswerText: null,
      points: 5,
    });
    const q3 = db.createExamQuestion({
      examId: exam.id,
      questionType: 'short_answer',
      promptAr: 'اكتب الفعل الماضي من الكلمة: go',
      promptEn: 'Write the past tense form of the verb: go',
      optionsJson: null,
      correctOptionIndex: null,
      correctBoolean: null,
      correctAnswerText: 'went',
      points: 10,
    });
    result.createdExams += 1;

    // Student Youssef: graded & published (18/20 - Passed)
    const youssefId = studentIds['student_youssef'];
    if (youssefId && actorTeacherId) {
      const attempt = db.startOrResumeExamAttempt(db.getExamById(exam.id)!, youssefId);
      db.submitStudentExamAttempt({
        submissionId: attempt.id,
        examId: exam.id,
        studentUserId: youssefId,
        maxScore: 20,
        answers: [
          { questionId: q1.id, selectedOptionIndex: 1, selectedBoolean: null, answerText: null, pointsAwarded: 5, autoGraded: true },
          { questionId: q2.id, selectedOptionIndex: null, selectedBoolean: 0, answerText: null, pointsAwarded: 5, autoGraded: true },
          { questionId: q3.id, selectedOptionIndex: null, selectedBoolean: null, answerText: 'went', pointsAwarded: null, autoGraded: false },
        ],
        finalStatus: 'submitted',
        finalScore: null,
        publishImmediately: false,
      });
      db.gradeExamSubmission({
        submissionId: attempt.id,
        actorUserId: actorTeacherId,
        actorRole: 'teacher',
        answerGrades: [
          { questionId: q1.id, pointsAwarded: 5, teacherFeedback: null },
          { questionId: q2.id, pointsAwarded: 5, teacherFeedback: null },
          { questionId: q3.id, pointsAwarded: 8, teacherFeedback: 'إجابة صحيحة — ممتاز!' },
        ],
        totalScore: 18,
        teacherFeedback: 'أداء رائع يا يوسف! استمر على هذا المستوى.',
        publishResults: true,
        reason: 'Demo initial grading',
      });
      result.createdSubmissions += 1;
    }

    // Student Salma: submitted and awaiting teacher grading
    const salmaId = studentIds['student_salma'];
    if (salmaId) {
      const attempt = db.startOrResumeExamAttempt(db.getExamById(exam.id)!, salmaId);
      db.submitStudentExamAttempt({
        submissionId: attempt.id,
        examId: exam.id,
        studentUserId: salmaId,
        maxScore: 20,
        answers: [
          { questionId: q1.id, selectedOptionIndex: 1, selectedBoolean: null, answerText: null, pointsAwarded: 5, autoGraded: true },
          { questionId: q2.id, selectedOptionIndex: null, selectedBoolean: 1, answerText: null, pointsAwarded: 0, autoGraded: true },
          { questionId: q3.id, selectedOptionIndex: null, selectedBoolean: null, answerText: 'went', pointsAwarded: null, autoGraded: false },
        ],
        finalStatus: 'submitted',
        finalScore: null,
        publishImmediately: false,
      });
      result.createdSubmissions += 1;
    }
  }

  if (prep2CourseId && !existingExams.some((e) => e.title_en === 'Prep 2 Tenses Checkpoint')) {
    const exam = db.createExam({
      courseId: prep2CourseId,
      academicGrade: 'prep_2',
      titleAr: 'اختبار الأزمنة — الصف الثاني الإعدادي',
      titleEn: 'Prep 2 Tenses Checkpoint',
      instructions: 'اختبار تقييم سريع للأزمنة المستمرة والتامة.',
      scheduledAt: new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString(),
      durationMinutes: 20,
      maxScore: 10,
      passScore: 6,
      showAnswersAfterGrading: true,
      status: 'closed',
      createdByUserId: actorTeacherId,
    });
    const q1 = db.createExamQuestion({
      examId: exam.id,
      questionType: 'mcq',
      promptAr: 'I have lived here ____ 2020.',
      promptEn: 'I have lived here ____ 2020.',
      optionsJson: JSON.stringify(['for', 'since', 'yet', 'ago']),
      correctOptionIndex: 1,
      correctBoolean: null,
      correctAnswerText: null,
      points: 10,
    });
    result.createdExams += 1;

    const omarId = studentIds['student_omar'];
    if (omarId) {
      const attempt = db.startOrResumeExamAttempt(db.getExamById(exam.id)!, omarId);
      db.submitStudentExamAttempt({
        submissionId: attempt.id,
        examId: exam.id,
        studentUserId: omarId,
        maxScore: 10,
        answers: [
          { questionId: q1.id, selectedOptionIndex: 0, selectedBoolean: null, answerText: null, pointsAwarded: 0, autoGraded: true },
        ],
        finalStatus: 'graded',
        finalScore: 0,
        publishImmediately: true,
      });
      if (actorTeacherId) {
        db.gradeExamSubmission({
          submissionId: attempt.id,
          actorUserId: actorTeacherId,
          actorRole: 'teacher',
          answerGrades: [{ questionId: q1.id, pointsAwarded: 5, teacherFeedback: 'راجع الفرق بين since و for.' }],
          totalScore: 5,
          teacherFeedback: 'تحتاج مراجعة درس المضارع التام.',
          publishResults: true,
          reason: 'Partial credit granted in demo review',
        });
      }
      result.createdSubmissions += 1;
    }
  }

  if (sec1CourseId && !existingExams.some((e) => e.title_en === 'Sec 1 Passive Voice Quiz')) {
    const exam = db.createExam({
      courseId: sec1CourseId,
      academicGrade: 'sec_1',
      titleAr: 'اختبار المبني للمجهول — الصف الأول الثانوي',
      titleEn: 'Sec 1 Passive Voice Quiz',
      instructions: 'أجب عن الأسئلة بدقة خلال الوقت المحدد.',
      scheduledAt: new Date(Date.now() + 1000 * 60 * 60 * 48).toISOString(),
      durationMinutes: 30,
      maxScore: 20,
      passScore: 12,
      showAnswersAfterGrading: true,
      status: 'scheduled',
      createdByUserId: teacherIds['teacher_nadia'] ?? actorTeacherId,
    });
    const q1 = db.createExamQuestion({
      examId: exam.id,
      questionType: 'mcq',
      promptAr: 'The report ____ yesterday by the team.',
      promptEn: 'The report ____ yesterday by the team.',
      optionsJson: JSON.stringify(['wrote', 'was written', 'is writing', 'writes']),
      correctOptionIndex: 1,
      correctBoolean: null,
      correctAnswerText: null,
      points: 10,
    });
    const q2 = db.createExamQuestion({
      examId: exam.id,
      questionType: 'true_false',
      promptAr: 'الجملة المبنية للمجهول تبدأ دائماً بالمفعول به.',
      promptEn: 'A passive voice sentence begins with the object of the active sentence.',
      optionsJson: null,
      correctOptionIndex: null,
      correctBoolean: 1,
      correctAnswerText: null,
      points: 10,
    });
    result.createdExams += 1;

    const mariamId = studentIds['student_mariam'];
    if (mariamId) {
      const attempt = db.startOrResumeExamAttempt(db.getExamById(exam.id)!, mariamId);
      db.submitStudentExamAttempt({
        submissionId: attempt.id,
        examId: exam.id,
        studentUserId: mariamId,
        maxScore: 20,
        answers: [
          { questionId: q1.id, selectedOptionIndex: 1, selectedBoolean: null, answerText: null, pointsAwarded: 10, autoGraded: true },
          { questionId: q2.id, selectedOptionIndex: null, selectedBoolean: 1, answerText: null, pointsAwarded: 10, autoGraded: true },
        ],
        finalStatus: 'graded',
        finalScore: 20,
        publishImmediately: true,
      });
      result.createdSubmissions += 1;
    }
  }

  // ---------- 6. Announcements ----------
  const announcementSpecs: Array<{
    academicGrade: AcademicGrade | null;
    titleAr: string;
    titleEn: string;
    bodyAr: string;
    bodyEn: string;
    status: 'published' | 'draft';
  }> = [
    {
      academicGrade: null,
      titleAr: 'مرحباً بكم في الفصل الدراسي الجديد — HJ Academy',
      titleEn: 'Welcome to the New Term — HJ Academy',
      bodyAr: 'تم نشر المقررات الدراسية والمذكرات والاختبارات التجريبية. يمكن تعديل جميع القيم والبيانات بسهولة من لوحة التحكم.',
      bodyEn: 'Sample courses, notes, and exams are now live. You can edit or replace every demo value directly from your dashboard.',
      status: 'published',
    },
    {
      academicGrade: 'prep_1',
      titleAr: 'موعد اختبار القواعد الأول للصف الأول الإعدادي',
      titleEn: 'Prep 1 Grammar Quiz Schedule',
      bodyAr: 'يرجى مراجعة ملخص زمن المضارع البسيط قبل بدء الاختبار الإلكتروني المتاح في تبويب الاختبارات.',
      bodyEn: 'Please review the Present Simple summary PDF before starting the online quiz under the Exams tab.',
      status: 'published',
    },
    {
      academicGrade: 'sec_1',
      titleAr: 'ورشة تدريبية حول كتابة المقال الأكاديمي',
      titleEn: 'Academic Essay Writing Workshop',
      bodyAr: 'سيتم فتح جلسة مراجعة للفقرة الأكاديمية والمبني للمجهول نهاية الأسبوع.',
      bodyEn: 'A revision session covering paragraph structure and passive voice will be held this weekend.',
      status: 'published',
    },
    {
      academicGrade: 'prep_2',
      titleAr: 'مسودة إعلان: مراجعة منتصف الفصل',
      titleEn: 'Draft Notice: Midterm Revision',
      bodyAr: 'هذه مسودة إعلان غير ظاهرة للطلاب بعد حتى يتم نشرها.',
      bodyEn: 'This draft announcement is hidden from students until published.',
      status: 'draft',
    },
  ];

  const existingAnnouncements = db.listAnnouncements({});
  for (const aSpec of announcementSpecs) {
    if (existingAnnouncements.some((a) => a.title_en === aSpec.titleEn)) {
      continue;
    }
    db.createAnnouncement({
      academicGrade: aSpec.academicGrade,
      titleAr: aSpec.titleAr,
      titleEn: aSpec.titleEn,
      bodyAr: aSpec.bodyAr,
      bodyEn: aSpec.bodyEn,
      status: aSpec.status,
      createdByUserId: actorTeacherId ?? 1,
    });
    result.createdAnnouncements += 1;
  }

  return result;
}

async function main() {
  const config = loadConfig();
  ensurePersistentDirectories(config);
  const db = new DatabaseClient(config.databasePath);
  try {
    const res = await seedDemoDatabase(db, config.privateStorageDir);
    console.log('[seed-demo] Done:', JSON.stringify(res, null, 2));
    if (res.generatedPassword) {
      console.log(
        `[seed-demo] Generated one-time password for newly created demo accounts (set DEMO_SEED_PASSWORD to choose your own): ${res.generatedPassword}`,
      );
    }
  } finally {
    db.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error('[seed-demo] Failed:', err);
    process.exit(1);
  });
}
