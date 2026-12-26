// المحتوى الطبي الجاهز لشاشات التقييم والنوت والخطة.
//
// أسماء الاختبارات أسماء متعارف عليها، والمدى الطبيعي من قيم AAOS (والعمود القطني من AMA).
// ده مرجع للمقارنة، مش تشخيص: الأخصائي هو اللي بيقرر، وكل حاجة هنا بتتعدّل في الشاشة.
import { getLang } from '../lib/i18n.js';

export const T = (en, ar) => (getLang() === 'ar' ? ar : en);
/** الاسم من سطر شكله [key, en, ar] */
export const nm = (row) => (row ? T(row[1], row[2]) : '');

export const REGIONS = [
  ['head', 'Head and jaw', 'الراس والفك'], ['neck', 'Neck', 'الرقبة'], ['shoulder', 'Shoulder', 'الكتف'], ['elbow', 'Elbow', 'الكوع'],
  ['wrist', 'Wrist and hand', 'الرسغ واليد'], ['chest', 'Chest and upper back', 'الصدر وأعلى الظهر'], ['back', 'Lower back', 'أسفل الظهر'], ['hip', 'Hip', 'الفخذ والحوض'],
  ['knee', 'Knee', 'الركبة'], ['ankle', 'Ankle and foot', 'الكاحل والقدم'],
];
// مجموعة مش منطقة: اختبارات تنفع مع أي منطقة
export const GENERAL = ['general', 'Neuro, balance and fitness', 'أعصاب واتزان ولياقة'];
export const regionName = (k) => nm([...REGIONS, GENERAL].find((r) => r[0] === k));
export const SPINAL = ['neck', 'chest', 'back'];

// [key, en, ar, normal°] — axial: الحركة مالهاش يمين وشمال
export const ROM = {
  neck: { axial: [['flexion', 'Flexion', 'ثني', 45], ['extension', 'Extension', 'مد', 45]],
    sided: [['side_flexion', 'Side flexion', 'ثني جانبي', 45], ['rotation', 'Rotation', 'دوران', 60]] },
  back: { axial: [['flexion', 'Flexion', 'ثني', 60], ['extension', 'Extension', 'مد', 25]],
    sided: [['side_flexion', 'Side flexion', 'ثني جانبي', 25]] },
  // حركة الجذع كله من عند الصدر (AAOS)
  chest: { axial: [['flexion', 'Flexion', 'ثني', 80], ['extension', 'Extension', 'مد', 25]],
    sided: [['side_flexion', 'Side flexion', 'ثني جانبي', 35], ['rotation', 'Rotation', 'دوران', 45]] },
  shoulder: { sided: [['flexion', 'Flexion', 'رفع أمامي', 180], ['extension', 'Extension', 'مد للخلف', 60], ['abduction', 'Abduction', 'رفع جانبي', 180],
    ['internal_rotation', 'Internal rotation', 'دوران داخلي', 70], ['external_rotation', 'External rotation', 'دوران خارجي', 90]] },
  elbow: { sided: [['flexion', 'Flexion', 'ثني', 150], ['extension', 'Extension', 'مد', 0], ['pronation', 'Pronation', 'كب', 80], ['supination', 'Supination', 'بطح', 80]] },
  wrist: { sided: [['flexion', 'Flexion', 'ثني', 80], ['extension', 'Extension', 'مد', 70], ['radial_deviation', 'Radial deviation', 'ميل ناحية الإبهام', 20], ['ulnar_deviation', 'Ulnar deviation', 'ميل ناحية الخنصر', 30]] },
  hip: { sided: [['flexion', 'Flexion', 'ثني', 120], ['extension', 'Extension', 'مد', 30], ['abduction', 'Abduction', 'إبعاد', 45], ['adduction', 'Adduction', 'تقريب', 30],
    ['internal_rotation', 'Internal rotation', 'دوران داخلي', 45], ['external_rotation', 'External rotation', 'دوران خارجي', 45]] },
  knee: { sided: [['flexion', 'Flexion', 'ثني', 135], ['extension', 'Extension', 'مد', 0]] },
  ankle: { sided: [['dorsiflexion', 'Dorsiflexion', 'رفع القدم', 20], ['plantarflexion', 'Plantarflexion', 'خفض القدم', 50], ['inversion', 'Inversion', 'قلب للداخل', 35], ['eversion', 'Eversion', 'قلب للخارج', 15]] },
};
export const movementsOf = (region) => {
  const r = ROM[region];
  if (!r) return [];
  return [...(r.axial || []).map((m) => ({ m, axial: true })), ...(r.sided || []).map((m) => ({ m, axial: false }))];
};

export const MUSCLES = {
  head: [['jaw_closers', 'Jaw closers (masseter, temporalis)', 'عضلات قفل الفك', 1], ['jaw_openers', 'Jaw openers', 'عضلات فتح الفك', 1], ['facial', 'Facial muscles', 'عضلات الوش'], ['deep_neck_flexors', 'Deep neck flexors', 'مثنيات الرقبة العميقة', 1]],
  chest: [['pectoralis_major', 'Pectoralis major', 'الصدرية الكبرى'], ['serratus_anterior', 'Serratus anterior', 'المسننة الأمامية'], ['middle_trapezius', 'Middle trapezius', 'شبه المنحرفة الوسطى'], ['lower_trapezius', 'Lower trapezius', 'شبه المنحرفة السفلى'], ['thoracic_extensors', 'Upper back extensors', 'باسطات أعلى الظهر', 1], ['diaphragm', 'Diaphragm', 'الحجاب الحاجز', 1]],
  neck: [['deep_neck_flexors', 'Deep neck flexors', 'مثنيات الرقبة العميقة', 1], ['upper_trapezius', 'Upper trapezius', 'شبه المنحرفة العليا'], ['middle_trapezius', 'Middle trapezius', 'شبه المنحرفة الوسطى']],
  back: [['abdominals', 'Abdominals', 'عضلات البطن', 1], ['back_extensors', 'Back extensors', 'باسطات الظهر', 1], ['gluteus_maximus', 'Gluteus maximus', 'الألوية الكبرى'], ['gluteus_medius', 'Gluteus medius', 'الألوية الوسطى']],
  shoulder: [['deltoid', 'Deltoid', 'الدالية'], ['supraspinatus', 'Supraspinatus', 'فوق الشوكة'], ['external_rotators', 'External rotators', 'المدورات الخارجية'], ['subscapularis', 'Subscapularis', 'تحت الكتف'], ['serratus_anterior', 'Serratus anterior', 'المسننة الأمامية']],
  elbow: [['biceps', 'Biceps', 'ذات الرأسين'], ['triceps', 'Triceps', 'ثلاثية الرؤوس']],
  wrist: [['wrist_extensors', 'Wrist extensors', 'باسطات الرسغ'], ['wrist_flexors', 'Wrist flexors', 'مثنيات الرسغ'], ['grip', 'Grip', 'القبضة']],
  hip: [['iliopsoas', 'Hip flexors', 'مثنيات الفخذ'], ['gluteus_maximus', 'Gluteus maximus', 'الألوية الكبرى'], ['gluteus_medius', 'Gluteus medius', 'الألوية الوسطى'], ['adductors', 'Adductors', 'المقربات']],
  knee: [['quadriceps', 'Quadriceps', 'الفخذ الأمامية'], ['hamstrings', 'Hamstrings', 'الفخذ الخلفية'], ['gluteus_medius', 'Gluteus medius', 'الألوية الوسطى']],
  ankle: [['tibialis_anterior', 'Tibialis anterior', 'الظنبوبية الأمامية'], ['calf', 'Calf', 'السمانة'], ['peroneals', 'Peroneals', 'الشظوية'], ['tibialis_posterior', 'Tibialis posterior', 'الظنبوبية الخلفية']],
};

// كل عضلة ليها اختبار قوة: [key, en, ar, axial, المنطقة]. القايمة القصيرة في MUSCLES هي اللي بتظهر جاهزة، والباقي بيتضاف من دليل المنطقة أو بالاسم.
export const MMT = [
  ['jaw_closers', 'Jaw closers (masseter, temporalis)', 'عضلات قفل الفك', 1, 'head'], ['jaw_openers', 'Jaw openers', 'عضلات فتح الفك', 1, 'head'], ['facial', 'Facial muscles', 'عضلات الوش', 0, 'head'],
  ['deep_neck_flexors', 'Deep neck flexors', 'مثنيات الرقبة العميقة', 1, 'neck'], ['neck_flexors', 'Neck flexors', 'مثنيات الرقبة', 1, 'neck'], ['neck_extensors', 'Neck extensors', 'باسطات الرقبة', 1, 'neck'], ['sternocleidomastoid', 'Sternocleidomastoid', 'القصية الترقوية الخشائية', 0, 'neck'], ['scalenes', 'Scalenes', 'الأخمعية', 0, 'neck'],
  ['upper_trapezius', 'Upper trapezius', 'شبه المنحرفة العليا', 0, 'neck'], ['levator_scapulae', 'Levator scapulae', 'رافعة لوح الكتف', 0, 'neck'],
  ['middle_trapezius', 'Middle trapezius', 'شبه المنحرفة الوسطى', 0, 'chest'], ['lower_trapezius', 'Lower trapezius', 'شبه المنحرفة السفلى', 0, 'chest'], ['rhomboids', 'Rhomboids', 'المعينية', 0, 'chest'], ['serratus_anterior', 'Serratus anterior', 'المسننة الأمامية', 0, 'chest'], ['pectoralis_major', 'Pectoralis major', 'الصدرية الكبرى', 0, 'chest'], ['pectoralis_minor', 'Pectoralis minor', 'الصدرية الصغرى', 0, 'chest'], ['thoracic_extensors', 'Upper back extensors', 'باسطات أعلى الظهر', 1, 'chest'], ['diaphragm', 'Diaphragm', 'الحجاب الحاجز', 1, 'chest'],
  ['deltoid', 'Deltoid', 'الدالية', 0, 'shoulder'], ['deltoid_anterior', 'Anterior deltoid', 'الدالية الأمامية', 0, 'shoulder'], ['deltoid_middle', 'Middle deltoid', 'الدالية الوسطى', 0, 'shoulder'], ['deltoid_posterior', 'Posterior deltoid', 'الدالية الخلفية', 0, 'shoulder'], ['supraspinatus', 'Supraspinatus', 'فوق الشوكة', 0, 'shoulder'], ['external_rotators', 'External rotators', 'المدورات الخارجية', 0, 'shoulder'], ['subscapularis', 'Subscapularis', 'تحت الكتف', 0, 'shoulder'], ['latissimus_dorsi', 'Latissimus dorsi', 'الظهرية العريضة', 0, 'shoulder'], ['teres_major', 'Teres major', 'المدورة الكبرى', 0, 'shoulder'], ['coracobrachialis', 'Coracobrachialis', 'الغرابية العضدية', 0, 'shoulder'],
  ['biceps', 'Biceps', 'ذات الرأسين', 0, 'elbow'], ['brachialis', 'Brachialis', 'العضدية', 0, 'elbow'], ['brachioradialis', 'Brachioradialis', 'العضدية الكعبرية', 0, 'elbow'], ['triceps', 'Triceps', 'ثلاثية الرؤوس', 0, 'elbow'], ['supinator', 'Supinator', 'الباطحة', 0, 'elbow'], ['pronators', 'Pronators', 'الكابّات', 0, 'elbow'],
  ['wrist_extensors', 'Wrist extensors', 'باسطات الرسغ', 0, 'wrist'], ['ecr', 'Extensor carpi radialis', 'باسطة الرسغ الكعبرية', 0, 'wrist'], ['ecu', 'Extensor carpi ulnaris', 'باسطة الرسغ الزندية', 0, 'wrist'], ['wrist_flexors', 'Wrist flexors', 'مثنيات الرسغ', 0, 'wrist'], ['fcr', 'Flexor carpi radialis', 'مثنية الرسغ الكعبرية', 0, 'wrist'], ['fcu', 'Flexor carpi ulnaris', 'مثنية الرسغ الزندية', 0, 'wrist'], ['grip', 'Grip', 'القبضة', 0, 'wrist'],
  ['finger_extensors', 'Finger extensors', 'باسطات الأصابع', 0, 'wrist'], ['fds', 'Flexor digitorum superficialis', 'مثنية الأصابع السطحية', 0, 'wrist'], ['fdp', 'Flexor digitorum profundus', 'مثنية الأصابع العميقة', 0, 'wrist'], ['lumbricals', 'Lumbricals', 'الخراطينية', 0, 'wrist'], ['dorsal_interossei', 'Dorsal interossei', 'بين العظام الظهرية', 0, 'wrist'], ['palmar_interossei', 'Palmar interossei', 'بين العظام الراحية', 0, 'wrist'], ['digiti_minimi', 'Little finger muscles', 'عضلات الخنصر', 0, 'wrist'],
  ['fpl', 'Flexor pollicis longus', 'مثنية الإبهام الطويلة', 0, 'wrist'], ['fpb', 'Flexor pollicis brevis', 'مثنية الإبهام القصيرة', 0, 'wrist'], ['epl', 'Extensor pollicis longus', 'باسطة الإبهام الطويلة', 0, 'wrist'], ['epb', 'Extensor pollicis brevis', 'باسطة الإبهام القصيرة', 0, 'wrist'], ['apl', 'Abductor pollicis longus', 'مبعدة الإبهام الطويلة', 0, 'wrist'], ['apb', 'Abductor pollicis brevis', 'مبعدة الإبهام القصيرة', 0, 'wrist'], ['adductor_pollicis', 'Adductor pollicis', 'مقربة الإبهام', 0, 'wrist'], ['opponens_pollicis', 'Opponens pollicis', 'مقابلة الإبهام', 0, 'wrist'],
  ['abdominals', 'Abdominals', 'عضلات البطن', 1, 'back'], ['obliques', 'Obliques', 'العضلات المائلة', 0, 'back'], ['transversus', 'Transversus abdominis', 'المستعرضة البطنية', 1, 'back'], ['back_extensors', 'Back extensors', 'باسطات الظهر', 1, 'back'], ['multifidus', 'Multifidus', 'المالتيفيدس', 0, 'back'], ['quadratus_lumborum', 'Quadratus lumborum', 'المربعة القطنية', 0, 'back'],
  ['iliopsoas', 'Hip flexors', 'مثنيات الفخذ', 0, 'hip'], ['sartorius', 'Sartorius', 'الخياطية', 0, 'hip'], ['gluteus_maximus', 'Gluteus maximus', 'الألوية الكبرى', 0, 'hip'], ['gluteus_medius', 'Gluteus medius', 'الألوية الوسطى', 0, 'hip'], ['tfl', 'Tensor fasciae latae', 'موترة اللفافة العريضة', 0, 'hip'], ['adductors', 'Adductors', 'المقربات', 0, 'hip'], ['hip_er', 'Hip external rotators', 'مدورات الفخذ للخارج', 0, 'hip'], ['hip_ir', 'Hip internal rotators', 'مدورات الفخذ للداخل', 0, 'hip'],
  ['quadriceps', 'Quadriceps', 'الفخذ الأمامية', 0, 'knee'], ['hamstrings', 'Hamstrings', 'الفخذ الخلفية', 0, 'knee'], ['popliteus', 'Popliteus', 'المأبضية', 0, 'knee'],
  ['tibialis_anterior', 'Tibialis anterior', 'الظنبوبية الأمامية', 0, 'ankle'], ['calf', 'Calf', 'السمانة', 0, 'ankle'], ['soleus', 'Soleus', 'النعلية', 0, 'ankle'], ['peroneals', 'Peroneals', 'الشظوية', 0, 'ankle'], ['tibialis_posterior', 'Tibialis posterior', 'الظنبوبية الخلفية', 0, 'ankle'], ['toe_extensors', 'Toe extensors', 'باسطات أصابع القدم', 0, 'ankle'], ['ehl', 'Extensor hallucis longus', 'باسطة إبهام القدم', 0, 'ankle'], ['toe_flexors', 'Toe flexors', 'مثنيات أصابع القدم', 0, 'ankle'], ['fhl', 'Flexor hallucis longus', 'مثنية إبهام القدم', 0, 'ankle'], ['foot_intrinsics', 'Small foot muscles', 'عضلات القدم الصغيرة', 0, 'ankle'],
];
export const muscleOf = (key) => MMT.find((m) => m[0] === key);

// اسم الاختبار ثابت باللغتين؛ اللي بيتترجم هو «بيفحص إيه».
// [key, name, en, ar, axial (من غير جهة), النوع, الوحدة لو النتيجة رقم]. طريقة كل اختبار وفيديوهاته في guide/tests.js
export const TEST_TYPES = [
  ['s', 'Special tests', 'اختبارات خاصة'], ['l', 'Ligaments and stability', 'أربطة وثبات'], ['n', 'Nerves', 'أعصاب'], ['j', 'Joint movement', 'حركة المفصل'],
  ['t', 'Muscle length', 'طول العضلات'], ['f', 'Endurance and balance', 'تحمّل واتزان'], ['b', 'Breathing', 'تنفس'], ['r', 'Safety first', 'أمان وعلامات خطر'],
];
export const UNITS = {
  cm: ['cm', 'سم'], mm: ['mm', 'مم'], s: ['s', 'ث'], m: ['m', 'م'], reps: ['times', 'مرة'], kg: ['kg', 'كجم'], lmin: ['L/min', 'لتر/د'], deg: ['°', '°'], mmhg: ['mmHg', 'mmHg'], fingers: ['fingers', 'صباع'],
  '/10': ['/10', '/10'], '/56': ['/56', '/56'], '/100': ['/100', '/100'], fpi: ['(-12 to +12)', '(من ‎-12 لـ +12)'], mas: ['/4', '/4'],
};
export const MAS = ['0', '1', '1+', '2', '3', '4'];
export const TESTS = {
  head: [['tmj_open', 'Mouth opening', 'Jaw range', 'فتحة الفك', 1, 'j', 'mm'], ['tmj_lateral', 'Jaw side movement', 'Jaw range', 'حركة الفك للجنب', 0, 'j', 'mm'], ['tmj_click', 'Jaw click on opening', 'Disc displacement', 'تحرك غضروف الفك', 0, 'j'],
    ['tmj_glide', 'Jaw distraction', 'Stiff or painful joint', 'تيبّس أو ألم المفصل', 0, 'j'], ['tmj_palp', 'Jaw muscles and joint palpation', 'Source of the pain', 'مصدر ألم الفك', 0, 's'], ['tmj_bite', 'Bite test', 'Joint or muscle', 'مفصل ولا عضلة', 0, 's'],
    ['facial_nerve', 'Facial nerve (CN VII)', 'Facial palsy', 'شلل العصب السابع', 0, 'n'], ['trigeminal', 'Trigeminal nerve (CN V)', 'Face sensation, chewing', 'إحساس الوش والمضغ', 0, 'n'], ['eye_movements', 'Eye movements (CN III, IV, VI)', 'Cranial nerves', 'أعصاب حركة العين', 0, 'n'], ['occipital', 'Occipital nerve (Tinel)', 'Occipital neuralgia', 'العصب القذالي', 0, 'n'],
    ['dix_hallpike', 'Dix-Hallpike', 'Posterior canal BPPV', 'دوخة القناة الخلفية (BPPV)', 0, 's'], ['head_roll', 'Supine roll', 'Horizontal canal BPPV', 'دوخة القناة الأفقية (BPPV)', 0, 's'], ['head_impulse', 'Head impulse', 'Inner ear', 'الأذن الداخلية', 0, 's']],
  neck: [['spurling', 'Spurling', 'Nerve root', 'جذر العصب', 0, 'n'], ['distraction', 'Cervical distraction', 'Nerve root', 'جذر العصب', 1, 'n'], ['shoulder_abduction', 'Shoulder abduction relief (Bakody)', 'Nerve root', 'جذر العصب', 0, 'n'],
    ['ultt1', 'ULTT (median)', 'Median nerve', 'العصب الأوسط', 0, 'n'], ['ultt_radial', 'ULTT (radial)', 'Radial nerve', 'العصب الكعبري', 0, 'n'], ['ultt_ulnar', 'ULTT (ulnar)', 'Ulnar nerve', 'العصب الزندي', 0, 'n'], ['arm_squeeze', 'Arm squeeze', 'Neck or shoulder source', 'المصدر رقبة ولا كتف', 0, 'n'],
    ['derm_ul', 'Dermatomes C4-T1', 'Sensation', 'الإحساس', 0, 'n'], ['myo_ul', 'Myotomes C5-T1', 'Nerve root power', 'قوة جذور الأعصاب', 0, 'n'], ['reflex_ul', 'Reflexes C5-C7', 'Nerve root or cord', 'جذر العصب أو الحبل الشوكي', 0, 'n'],
    ['adson', 'Adson', 'Thoracic outlet', 'مخرج الصدر', 0, 'n'], ['roos', 'Roos (elevated arm stress)', 'Thoracic outlet', 'مخرج الصدر', 0, 'n'], ['wright', 'Wright (hyperabduction)', 'Thoracic outlet', 'مخرج الصدر', 0, 'n'], ['costoclavicular', 'Costoclavicular (military brace)', 'Thoracic outlet', 'مخرج الصدر', 0, 'n'],
    ['flexion_rotation', 'Flexion-rotation test', 'C1-C2', 'حركة C1-C2', 0, 'j'], ['cervical_pa', 'Segment mobility C2-C7', 'Stiff level', 'الفقرة المتيبسة', 1, 'j'], ['facet_ext_rot', 'Extension-rotation', 'Facet joints', 'مفاصل الفقرات الخلفية', 0, 'j'], ['first_rib', 'First rib spring', 'First rib', 'الضلع الأول', 0, 'j'],
    ['sharp_purser', 'Sharp-Purser', 'Upper cervical stability', 'ثبات أعلى الرقبة', 1, 'l'], ['alar', 'Alar ligament stress', 'Upper cervical stability', 'ثبات أعلى الرقبة', 0, 'l'], ['transverse_lig', 'Transverse ligament stress', 'C1-C2 stability', 'ثبات C1-C2', 1, 'l'],
    ['ut_length', 'Upper trapezius length', 'Tightness', 'قصر العضلة', 0, 't'], ['lev_length', 'Levator scapulae length', 'Tightness', 'قصر العضلة', 0, 't'], ['scm_length', 'Sternocleidomastoid length', 'Tightness', 'قصر العضلة', 0, 't'], ['scalene_length', 'Scalenes length', 'Tightness', 'قصر العضلة', 0, 't'], ['suboccipital_length', 'Suboccipital length', 'Tightness', 'قصر العضلة', 1, 't'],
    ['ccft', 'Craniocervical flexion (CCFT)', 'Deep neck flexors', 'مثنيات الرقبة العميقة', 1, 'f', 'mmhg'], ['neck_flexor_endurance', 'Neck flexor endurance', 'Deep neck flexors', 'مثنيات الرقبة العميقة', 1, 'f', 's'], ['jpe', 'Joint position sense', 'Neck control', 'تحكم الرقبة', 0, 'f', 'cm'],
    ['canadian', 'Canadian C-spine rule', 'Need for X-ray', 'الحاجة لأشعة', 1, 'r'], ['hoffmann', 'Hoffmann', 'Spinal cord', 'الحبل الشوكي', 0, 'r'], ['lhermitte', 'Lhermitte', 'Spinal cord', 'الحبل الشوكي', 1, 'r'], ['vbi', 'Vertebral artery (held rotation)', 'Blood flow to the head', 'الدم الواصل للراس', 0, 'r']],
  chest: [['costochondral', 'Costochondral palpation', 'Costochondritis', 'التهاب غضاريف الضلوع', 0, 's'], ['hooking', 'Hooking manoeuvre', 'Slipping rib', 'انزلاق الضلع', 0, 's'], ['schepelmann', 'Schepelmann', 'Between the ribs: muscle or nerve', 'بين الضلوع: عضلة ولا عصب', 0, 's'], ['adams', 'Adams forward bend', 'Scoliosis', 'الجنف', 1, 's'], ['posture', 'Posture check', 'Kyphosis, round shoulders', 'التحدّب والكتف المتدور', 1, 's'],
    ['rib_spring', 'Rib spring', 'Rib joints', 'مفاصل الضلوع', 0, 'j'], ['thoracic_pa', 'Thoracic spring (PA)', 'Stiff level T1-T12', 'الفقرة المتيبسة T1-T12', 1, 'j'], ['thoracic_rotation', 'Seated trunk rotation', 'Upper back range', 'مدى أعلى الظهر', 0, 'j', 'deg'], ['occiput_wall', 'Occiput to wall', 'Stiff kyphosis', 'التحدّب الثابت', 1, 'j', 'cm'], ['sc_palp', 'Sternoclavicular joint', 'Pain or looseness', 'ألم أو حركة زيادة', 0, 'l'],
    ['pec_length', 'Pectoralis length', 'Major and minor', 'الصدرية الكبرى والصغرى', 0, 't'], ['scap_winging', 'Wall push-up (winging)', 'Long thoracic nerve', 'العصب الصدري الطويل', 0, 'n'],
    ['chest_expansion', 'Chest expansion', 'Rib movement', 'حركة الضلوع', 1, 'b', 'cm'], ['breathing_pattern', 'Breathing pattern (Hi-Lo)', 'Upper chest breathing', 'التنفس من أعلى الصدر', 1, 'b'], ['auscultation', 'Auscultation', 'Breath sounds', 'أصوات النفس', 0, 'b'], ['percussion', 'Percussion', 'Fluid, secretions or air', 'مية أو بلغم أو هوا', 0, 'b'], ['diaphragm_excursion', 'Diaphragm excursion', 'Diaphragm movement', 'حركة الحجاب الحاجز', 0, 'b', 'cm'], ['cough_flow', 'Peak cough flow', 'Cough strength', 'قوة الكحة', 1, 'b', 'lmin'],
    ['rib_compression', 'Rib compression', 'Rib fracture', 'كسر ضلع', 1, 'r'], ['fist_percussion', 'Closed fist percussion', 'Vertebral fracture', 'كسر في فقرة', 1, 'r'], ['supine_sign', 'Supine sign', 'Vertebral fracture', 'كسر في فقرة', 1, 'r']],
  back: [['slr', 'Straight leg raise (SLR)', 'Nerve root L5-S1', 'جذر العصب L5-S1', 0, 'n'], ['crossed_slr', 'Crossed SLR', 'Disc herniation', 'انزلاق غضروفي', 0, 'n'], ['slump', 'Slump', 'Neural tension', 'شد عصبي', 0, 'n'], ['femoral_stretch', 'Femoral nerve stretch', 'L2-L4', 'جذور L2-L4', 0, 'n'], ['bowstring', 'Bowstring', 'Sciatic nerve', 'عصب النسا', 0, 'n'],
    ['derm_ll', 'Dermatomes L2-S2', 'Sensation', 'الإحساس', 0, 'n'], ['myo_ll', 'Myotomes L2-S1', 'Nerve root power', 'قوة جذور الأعصاب', 0, 'n'], ['reflex_ll', 'Reflexes L4-S1', 'Nerve root or cord', 'جذر العصب أو الحبل الشوكي', 0, 'n'], ['beevor', 'Beevor', 'Abdominal nerves T8-T12', 'أعصاب البطن T8-T12', 1, 'n'],
    ['repeated', 'Repeated movements', 'Direction that helps', 'الاتجاه اللي بيريّح', 1, 's'], ['kemp', 'Kemp (quadrant)', 'Facet or nerve root', 'المفاصل الخلفية أو جذر العصب', 0, 's'], ['carnett', 'Carnett', 'Abdominal wall pain', 'ألم جدار البطن', 0, 's'], ['diastasis', 'Diastasis recti', 'Gap between the abdominals', 'تباعد عضلات البطن', 1, 's', 'fingers'],
    ['prone_instability', 'Prone instability', 'Lumbar instability', 'عدم ثبات قطني', 1, 'l'], ['plet', 'Passive lumbar extension', 'Lumbar instability', 'عدم ثبات قطني', 1, 'l'], ['step_off', 'Step-off palpation', 'Slipped vertebra', 'تزحزح الفقرات', 1, 'l'],
    ['si_distraction', 'SI distraction', 'SI joint', 'المفصل العجزي', 1, 'j'], ['thigh_thrust', 'Thigh thrust', 'SI joint', 'المفصل العجزي', 0, 'j'], ['si_compression', 'SI compression', 'SI joint', 'المفصل العجزي', 1, 'j'], ['sacral_thrust', 'Sacral thrust', 'SI joint', 'المفصل العجزي', 1, 'j'], ['gaenslen', 'Gaenslen', 'SI joint', 'المفصل العجزي', 0, 'j'], ['faber', 'FABER', 'Hip or SI joint', 'الفخذ أو المفصل العجزي', 0, 'j'], ['aslr', 'Active straight leg raise', 'Pelvic girdle', 'حزام الحوض', 0, 'j'],
    ['lumbar_pa', 'Lumbar spring (PA)', 'Stiff or loose level', 'الفقرة المتيبسة أو السايبة', 1, 'j'], ['schober', 'Schober', 'Lumbar flexion', 'مرونة أسفل الظهر', 1, 'j', 'cm'], ['coccyx', 'Coccyx palpation', 'Tailbone pain', 'ألم العصعص', 1, 'j'],
    ['hamstring_9090', 'Hamstring 90-90', 'Tightness', 'قصر الخلفية', 0, 't', 'deg'], ['sorensen', 'Sorensen', 'Back extensor endurance', 'تحمّل باسطات الظهر', 1, 'f', 's'], ['trunk_flexor', 'Trunk flexor hold', 'Abdominal endurance', 'تحمّل عضلات البطن', 1, 'f', 's'], ['side_bridge', 'Side bridge', 'Side trunk endurance', 'تحمّل جانب الجذع', 0, 'f', 's'], ['drawing_in', 'Drawing-in (pressure cuff)', 'Deep core control', 'تحكم العضلات العميقة', 1, 'f', 'mmhg'], ['movement_control', 'Movement control', 'Control of the lower back', 'التحكم في أسفل الظهر', 1, 'f'],
    ['cauda', 'Cauda equina questions', 'Emergency', 'طوارئ', 1, 'r'], ['red_flags', 'Red flags', 'Serious cause', 'سبب خطير', 1, 'r']],
  shoulder: [['neer', 'Neer', 'Subacromial pain', 'ألم تحت الأخرم', 0, 's'], ['hawkins', 'Hawkins-Kennedy', 'Subacromial pain', 'ألم تحت الأخرم', 0, 's'], ['painful_arc', 'Painful arc', 'Rotator cuff', 'الكفة المدورة', 0, 's'], ['empty_can', 'Empty can (Jobe)', 'Supraspinatus', 'فوق الشوكة', 0, 's'], ['full_can', 'Full can', 'Supraspinatus', 'فوق الشوكة', 0, 's'], ['resisted_er', 'Resisted external rotation', 'Infraspinatus', 'تحت الشوكة', 0, 's'],
    ['drop_arm', 'Drop arm', 'Rotator cuff tear', 'قطع الكفة المدورة', 0, 's'], ['er_lag', 'External rotation lag', 'Rotator cuff tear', 'قطع الكفة المدورة', 0, 's'], ['hornblower', 'Hornblower', 'Teres minor', 'المدورة الصغرى', 0, 's'], ['lift_off', 'Lift-off', 'Subscapularis', 'تحت الكتف', 0, 's'], ['belly_press', 'Belly press', 'Subscapularis', 'تحت الكتف', 0, 's'], ['bear_hug', 'Bear hug', 'Subscapularis', 'تحت الكتف', 0, 's'], ['ir_lag', 'Internal rotation lag', 'Subscapularis tear', 'قطع تحت الكتف', 0, 's'],
    ['speed', 'Speed', 'Biceps tendon', 'وتر ذات الرأسين', 0, 's'], ['yergason', 'Yergason', 'Biceps tendon', 'وتر ذات الرأسين', 0, 's'], ['obrien', 'O\'Brien', 'Labrum', 'الشفا الغضروفية', 0, 's'], ['biceps_load2', 'Biceps load II', 'SLAP lesion', 'الشفا من فوق (SLAP)', 0, 's'], ['crank', 'Crank', 'Labrum', 'الشفا الغضروفية', 0, 's'], ['dyskinesis', 'Scapular dyskinesis', 'Shoulder blade control', 'حركة لوح الكتف', 0, 's'], ['sat', 'Scapular assistance', 'Shoulder blade part', 'دور لوح الكتف', 0, 's'], ['srt', 'Scapular retraction', 'Shoulder blade part', 'دور لوح الكتف', 0, 's'],
    ['apprehension', 'Apprehension', 'Anterior instability', 'عدم ثبات أمامي', 0, 'l'], ['relocation', 'Relocation', 'Anterior instability', 'عدم ثبات أمامي', 0, 'l'], ['load_shift', 'Load and shift', 'Front and back laxity', 'رخاوة لقدام ولورا', 0, 'l'], ['sulcus', 'Sulcus sign', 'Inferior instability', 'عدم ثبات سفلي', 0, 'l'], ['jerk', 'Jerk', 'Posterior instability', 'عدم ثبات خلفي', 0, 'l'], ['kim', 'Kim', 'Posterior labrum', 'الشفا من ورا', 0, 'l'], ['cross_body', 'Cross-body adduction', 'AC joint', 'المفصل الأخرمي', 0, 'l'], ['ac_shear', 'AC shear', 'AC joint', 'المفصل الأخرمي', 0, 'l'], ['paxinos', 'Paxinos', 'AC joint', 'المفصل الأخرمي', 0, 'l'],
    ['coracoid_pain', 'Coracoid pain', 'Frozen shoulder', 'تيبس الكتف', 0, 'j'], ['shrug', 'Shrug sign', 'Stiff joint or cuff', 'تيبّس أو كفة ضعيفة', 0, 'j'], ['apley_scratch', 'Apley scratch', 'Combined movement', 'الحركة المركبة', 0, 'j'], ['capsule_glides', 'Capsule glides', 'Stiff capsule', 'تيبّس المحفظة', 0, 'j'], ['post_capsule', 'Posterior capsule (Tyler)', 'Tight at the back', 'قصر المحفظة من ورا', 0, 't'], ['lat_length', 'Latissimus length', 'Tightness', 'قصر العضلة', 0, 't'],
    ['axillary', 'Axillary nerve', 'Deltoid power and skin', 'قوة الدالية وإحساسها', 0, 'n'], ['olecranon', 'Olecranon-manubrium tap', 'Fracture or dislocation', 'كسر أو خلع', 0, 'r']],
  elbow: [['cozen', 'Cozen', 'Lateral elbow pain', 'ألم الكوع الخارجي', 0, 's'], ['mill', 'Mill', 'Lateral elbow pain', 'ألم الكوع الخارجي', 0, 's'], ['maudsley', 'Maudsley', 'Lateral elbow pain', 'ألم الكوع الخارجي', 0, 's'], ['golfer', 'Medial epicondyle test', 'Medial elbow pain', 'ألم الكوع الداخلي', 0, 's'], ['hook', 'Hook test', 'Lower biceps tendon', 'وتر البايسبس من تحت', 0, 's'],
    ['valgus_elbow', 'Valgus stress', 'Ulnar collateral ligament', 'الرباط الزندي', 0, 'l'], ['moving_valgus', 'Moving valgus stress', 'Ulnar collateral ligament', 'الرباط الزندي', 0, 'l'], ['varus_elbow', 'Varus stress', 'Radial collateral ligament', 'الرباط الكعبري', 0, 'l'], ['tabletop', 'Tabletop relocation', 'Outer elbow instability', 'عدم ثبات من بره', 0, 'l'],
    ['tinel_elbow', 'Tinel at elbow', 'Ulnar nerve', 'العصب الزندي', 0, 'n'], ['elbow_flexion_test', 'Elbow flexion test', 'Cubital tunnel', 'النفق المرفقي', 0, 'n'], ['radial_tunnel', 'Radial tunnel', 'Radial nerve', 'العصب الكعبري', 0, 'n'], ['pronator_syndrome', 'Pronator teres syndrome', 'Median nerve', 'العصب الأوسط', 0, 'n'],
    ['elbow_glide', 'Elbow joint play', 'Stiff joint', 'تيبّس المفصل', 0, 'j'], ['biceps_length', 'Biceps length', 'Tightness', 'قصر العضلة', 0, 't'], ['triceps_length', 'Triceps length', 'Tightness', 'قصر العضلة', 0, 't'], ['elbow_extension', 'Elbow extension', 'Fracture', 'كسر', 0, 'r']],
  wrist: [['phalen', 'Phalen', 'Carpal tunnel', 'النفق الرسغي', 0, 'n'], ['tinel_wrist', 'Tinel at wrist', 'Carpal tunnel', 'النفق الرسغي', 0, 'n'], ['carpal_compression', 'Carpal compression (Durkan)', 'Carpal tunnel', 'النفق الرسغي', 0, 'n'], ['froment', 'Froment', 'Ulnar nerve', 'العصب الزندي', 0, 'n'], ['wartenberg', 'Wartenberg', 'Ulnar nerve', 'العصب الزندي', 0, 'n'], ['hand_nerves', 'Quick hand nerve check', 'Radial, median, ulnar', 'الكعبري والأوسط والزندي', 0, 'n'], ['two_point', 'Two-point discrimination', 'Fingertip sensation', 'إحساس طرف الصباع', 0, 'n', 'mm'],
    ['finkelstein', 'Finkelstein', 'De Quervain', 'دي كيرفان', 0, 's'], ['cmc_grind', 'Thumb grind (CMC)', 'Thumb base joint', 'مفصل قاعدة الإبهام', 0, 's'], ['trigger', 'Trigger finger check', 'Tendon catching', 'تعليق الوتر', 0, 's'], ['elson', 'Elson', 'Extensor tendon', 'وتر فرد الصباع', 0, 's'], ['fdp_fds', 'Deep and superficial flexors', 'Flexor tendons', 'أوتار تني الصوابع', 0, 's'], ['tabletop_hand', 'Tabletop (Hueston)', 'Dupuytren', 'دوبويتران', 0, 's'], ['allen', 'Allen', 'Blood supply', 'الدم الواصل لليد', 0, 's'], ['hand_swelling', 'Figure-of-eight', 'Hand swelling', 'تورم اليد', 0, 's', 'cm'],
    ['watson', 'Watson', 'Scapholunate stability', 'ثبات الرسغ', 0, 'l'], ['lt_shuck', 'Lunotriquetral (shuck)', 'Lunotriquetral ligament', 'الرباط الهلالي المثلثي', 0, 'l'], ['midcarpal', 'Midcarpal shift', 'Midcarpal stability', 'ثبات نص الرسغ', 0, 'l'], ['tfcc_compression', 'TFCC compression', 'TFCC', 'الغضروف المثلثي', 0, 'l'], ['fovea', 'Fovea sign', 'TFCC', 'الغضروف المثلثي', 0, 'l'], ['druj', 'Distal radioulnar joint', 'Joint stability', 'ثبات مفصل الساعد من تحت', 0, 'l'], ['thumb_ucl', 'Thumb UCL stress', 'Ulnar collateral ligament', 'رباط الإبهام الداخلي', 0, 'l'],
    ['wrist_glide', 'Wrist and hand joint play', 'Stiff joint', 'تيبّس المفصل', 0, 'j'], ['kapandji', 'Kapandji', 'Thumb opposition', 'مقابلة الإبهام', 0, 'j', '/10'], ['bunnell', 'Bunnell-Littler', 'Hand intrinsic tightness', 'قصر عضلات اليد الصغيرة', 0, 't'],
    ['grip_kg', 'Grip strength', 'Dynamometer', 'بجهاز القبضة', 0, 'f', 'kg'], ['pinch_kg', 'Pinch strength', 'Pinch gauge', 'بجهاز القرصة', 0, 'f', 'kg'], ['snuffbox', 'Snuffbox tenderness', 'Scaphoid fracture', 'كسر الزورقي', 0, 'r']],
  hip: [['faber', 'FABER', 'Hip or SI joint', 'الفخذ أو المفصل العجزي', 0, 'j'], ['fadir', 'FADIR', 'Impingement or labrum', 'انحشار أو شفا', 0, 'j'], ['log_roll', 'Log roll', 'Joint irritability', 'تهيج المفصل', 0, 'j'], ['scour', 'Scour', 'Joint surface', 'سطح المفصل', 0, 'j'], ['hip_glide', 'Hip joint play', 'Stiff capsule', 'تيبّس المحفظة', 0, 'j'], ['posterior_impingement', 'Posterior impingement', 'Back of the joint', 'المفصل من ورا', 0, 'j'], ['craig', 'Craig', 'Twist of the thigh bone', 'لفة عضمة الفخذ', 0, 'j', 'deg'], ['leg_length', 'Leg length', 'Difference between legs', 'فرق طول الرجلين', 0, 'j', 'cm'],
    ['trendelenburg', 'Trendelenburg', 'Gluteus medius', 'الألوية الوسطى', 0, 's'], ['gt_palp', 'Side of hip palpation', 'Gluteal tendon', 'وتر الألوية', 0, 's'], ['sls30', '30-second single leg stance', 'Gluteal tendon', 'وتر الألوية', 0, 's'], ['fader_r', 'FADER-R', 'Gluteal tendon', 'وتر الألوية', 0, 's'], ['resisted_derotation', 'Resisted derotation', 'Gluteal tendon', 'وتر الألوية', 0, 's'], ['adductor_squeeze', 'Adductor squeeze', 'Groin pain', 'ألم المقربات', 1, 's'], ['situp_crossbody', 'Cross-body sit-up', 'Lower abdominal wall', 'جدار البطن من تحت', 0, 's'], ['stinchfield', 'Stinchfield', 'Hip joint or flexor', 'المفصل أو مثنيات الفخذ', 0, 's'], ['bent_knee_stretch', 'Bent-knee stretch', 'Upper hamstring tendon', 'وتر الخلفية من فوق', 0, 's'], ['ischiofemoral', 'Ischiofemoral impingement', 'Deep buttock pain', 'ألم عميق في الألية', 0, 's'],
    ['seated_piriformis', 'Seated piriformis stretch', 'Deep gluteal syndrome', 'ضغط على عصب النسا في الألية', 0, 'n'], ['active_piriformis', 'Active piriformis', 'Deep gluteal syndrome', 'ضغط على عصب النسا في الألية', 0, 'n'], ['fair', 'FAIR', 'Piriformis', 'الكمثرية', 0, 'n'], ['pelvic_compression', 'Pelvic compression', 'Meralgia paraesthetica', 'عصب جلد الفخذ الجانبي', 0, 'n'],
    ['thomas', 'Thomas', 'Hip flexor length', 'طول مثنيات الفخذ', 0, 't'], ['ober', 'Ober', 'ITB length', 'طول الشريط الحرقفي', 0, 't'], ['ely', 'Ely', 'Rectus femoris', 'المستقيمة الفخذية', 0, 't'], ['adductor_length', 'Adductor length', 'Tightness', 'قصر المقربات', 0, 't'],
    ['pubic_percussion', 'Patellar-pubic percussion', 'Hip fracture', 'كسر في الفخذ', 0, 'r'], ['fulcrum', 'Fulcrum', 'Femoral stress fracture', 'كسر إجهاد في الفخذ', 0, 'r'], ['sign_buttock', 'Sign of the buttock', 'Serious cause', 'سبب خطير', 0, 'r']],
  knee: [['lachman', 'Lachman', 'ACL', 'الرباط الصليبي الأمامي', 0, 'l'], ['anterior_drawer_knee', 'Anterior drawer', 'ACL', 'الرباط الصليبي الأمامي', 0, 'l'], ['pivot_shift', 'Pivot shift', 'ACL', 'الرباط الصليبي الأمامي', 0, 'l'], ['lever', 'Lever sign (Lelli)', 'ACL', 'الرباط الصليبي الأمامي', 0, 'l'], ['posterior_drawer', 'Posterior drawer', 'PCL', 'الرباط الصليبي الخلفي', 0, 'l'], ['sag', 'Posterior sag', 'PCL', 'الرباط الصليبي الخلفي', 0, 'l'], ['quad_active', 'Quadriceps active', 'PCL', 'الرباط الصليبي الخلفي', 0, 'l'], ['valgus_knee', 'Valgus stress', 'MCL', 'الرباط الداخلي', 0, 'l'], ['varus_knee', 'Varus stress', 'LCL', 'الرباط الخارجي', 0, 'l'], ['dial', 'Dial', 'Outer back corner', 'الركن الخلفي الخارجي', 0, 'l'], ['patellar_apprehension', 'Patellar apprehension', 'Patellar instability', 'عدم ثبات الرضفة', 0, 'l'],
    ['mcmurray', 'McMurray', 'Meniscus', 'الغضروف الهلالي', 0, 's'], ['thessaly', 'Thessaly', 'Meniscus', 'الغضروف الهلالي', 0, 's'], ['joint_line', 'Joint line tenderness', 'Meniscus', 'الغضروف الهلالي', 0, 's'], ['apley', 'Apley', 'Meniscus or ligament', 'الغضروف ولا الرباط', 0, 's'], ['bounce', 'Bounce home', 'Blocked straightening', 'فرد واقف قبل آخره', 0, 's'], ['patellar_grind', 'Patellar grind (Clarke)', 'Patellofemoral pain', 'ألم الرضفة', 0, 's'], ['pf_squat', 'Squat pain', 'Patellofemoral pain', 'ألم الرضفة', 0, 's'], ['patellar_tendon', 'Patellar tendon palpation', 'Jumper\'s knee', 'وتر الرضفة', 0, 's'], ['decline_squat', 'Single-leg decline squat', 'Jumper\'s knee', 'وتر الرضفة', 0, 's'], ['noble', 'Noble compression', 'ITB', 'الشريط الحرقفي', 0, 's'], ['hoffa', 'Hoffa', 'Fat pad', 'الوسادة الدهنية', 0, 's'], ['plica', 'Medial plica', 'Plica', 'طية جوه المفصل', 0, 's'], ['wilson', 'Wilson', 'Bone and cartilage lesion', 'إصابة في العظم والغضروف', 0, 's'], ['effusion', 'Effusion (sweep)', 'Joint swelling', 'تورم المفصل', 0, 's'], ['patellar_tap', 'Patellar tap', 'Large swelling', 'تورم كتير', 0, 's'], ['girth', 'Thigh and knee girth', 'Muscle loss or swelling', 'ضمور أو تورم', 0, 's', 'cm'],
    ['knee_glide', 'Knee joint play', 'Stiff joint', 'تيبّس المفصل', 0, 'j'], ['patellar_glide', 'Patellar glides', 'Kneecap movement', 'حركة الرضفة', 0, 'j'], ['patellar_tilt', 'Patellar tilt', 'Tight outer tissues', 'شد من بره', 0, 'j'], ['tibfib', 'Upper tibiofibular joint', 'Stiff or painful', 'تيبّس أو ألم', 0, 'j'],
    ['quad_lag', 'Extension lag', 'Quadriceps control', 'تحكم الأمامية', 0, 'f', 'deg'], ['single_leg_squat', 'Single-leg squat', 'Knee and pelvis control', 'تحكم الركبة والحوض', 0, 'f'], ['y_balance', 'Y-balance', 'Dynamic balance', 'الاتزان مع الحركة', 0, 'f', 'cm'], ['hop', 'Single hop', 'Return to sport', 'الرجوع للرياضة', 0, 'f', 'cm'], ['peroneal_nerve', 'Common peroneal nerve', 'Foot drop', 'سقوط القدم', 0, 'n'], ['ottawa_knee', 'Ottawa knee rules', 'Need for X-ray', 'الحاجة لأشعة', 0, 'r']],
  ankle: [['anterior_drawer_ankle', 'Anterior drawer', 'ATFL', 'الرباط الشظوي الأمامي', 0, 'l'], ['talar_tilt', 'Talar tilt', 'CFL', 'الرباط الشظوي العقبي', 0, 'l'], ['deltoid_tilt', 'Eversion stress', 'Deltoid ligament', 'الرباط الدالي', 0, 'l'], ['squeeze', 'Squeeze', 'Syndesmosis', 'الرباط العلوي', 0, 'l'], ['er_stress', 'External rotation stress', 'Syndesmosis', 'الرباط العلوي', 0, 'l'], ['cotton', 'Cotton', 'Syndesmosis', 'الرباط العلوي', 0, 'l'], ['peroneal_sublux', 'Peroneal subluxation', 'Peroneal tendons', 'أوتار الشظوية', 0, 'l'],
    ['thompson', 'Thompson', 'Achilles rupture', 'قطع وتر أكيلس', 0, 's'], ['matles', 'Matles', 'Achilles rupture', 'قطع وتر أكيلس', 0, 's'], ['royal_london', 'Royal London', 'Achilles tendon', 'وتر أكيلس', 0, 's'], ['arc', 'Arc sign', 'Tendon or its sheath', 'الوتر ولا غلافه', 0, 's'], ['windlass', 'Windlass', 'Plantar fascia', 'اللفافة الأخمصية', 0, 's'], ['shin_palp', 'Inner shin palpation', 'Shin splints', 'ألم قصبة الساق', 0, 's'], ['ant_impinge', 'Forced dorsiflexion', 'Front impingement', 'انحشار من قدام', 0, 's'], ['heel_thrust', 'Heel thrust', 'Back impingement', 'انحشار من ورا', 0, 's'], ['coleman', 'Coleman block', 'High arch', 'القوس العالي', 0, 's'],
    ['mulder', 'Mulder', 'Morton\'s neuroma', 'ورم مورتون العصبي', 0, 'n'], ['tinel_ankle', 'Tinel at ankle', 'Tibial nerve', 'العصب الظنبوبي', 0, 'n'], ['dors_ever', 'Dorsiflexion-eversion', 'Tarsal tunnel', 'النفق الكاحلي', 0, 'n'],
    ['lunge', 'Weight-bearing lunge', 'Dorsiflexion range', 'مدى رفع القدم', 0, 'j', 'cm'], ['ankle_glide', 'Ankle and foot joint play', 'Stiff joint', 'تيبّس المفصل', 0, 'j'], ['midfoot', 'Midfoot joints (Lisfranc)', 'Midfoot sprain', 'التواء نص القدم', 0, 'j'], ['big_toe', 'Big toe extension', 'Stiff big toe', 'تيبّس إبهام القدم', 0, 'j', 'deg'], ['navicular_drop', 'Navicular drop', 'Flat foot', 'الفلات فوت', 0, 'j', 'mm'], ['fpi', 'Foot posture index', 'Flat or high arch', 'فلات ولا قوس عالي', 0, 'j', 'fpi'],
    ['calf_length', 'Calf length (Silfverskiold)', 'Tightness', 'قصر السمانة', 0, 't'], ['heel_rise', 'Single heel raises', 'Calf, tibialis posterior', 'السمانة والظنبوبية الخلفية', 0, 'f', 'reps'],
    ['ottawa', 'Ottawa ankle rules', 'Need for X-ray', 'الحاجة لأشعة', 0, 'r'], ['heel_squeeze', 'Heel squeeze', 'Heel stress fracture', 'كسر إجهاد في الكعب', 0, 'r'], ['hop_pain', 'Hop test', 'Stress fracture', 'كسر إجهاد', 0, 'r'], ['tuning_fork', 'Tuning fork', 'Fracture', 'كسر', 0, 'r'], ['foot_pulses', 'Foot pulses', 'Blood supply', 'الدم الواصل للقدم', 0, 'r']],
  general: [['mas', 'Modified Ashworth', 'Spasticity', 'الشد العصبي', 0, 'n', 'mas'], ['clonus', 'Clonus', 'Central nerve lesion', 'إصابة عصبية مركزية', 0, 'n'], ['pronator_drift', 'Pronator drift', 'Central arm weakness', 'ضعف مركزي في الدراع', 0, 'n'], ['finger_nose', 'Finger to nose', 'Arm coordination', 'توافق الدراع', 0, 'n'], ['heel_shin', 'Heel to shin', 'Leg coordination', 'توافق الرجل', 0, 'n'], ['monofilament', '10 g monofilament', 'Protective sensation', 'الإحساس الواقي للقدم', 0, 'n'],
    ['romberg', 'Modified Romberg', 'Balance senses', 'حواس الاتزان', 1, 'f', 's'], ['sls', 'Single leg stance', 'Balance', 'الاتزان', 0, 'f', 's'], ['tug', 'Timed Up and Go', 'Fall risk', 'خطر الوقوع', 1, 'f', 's'], ['berg', 'Berg balance', 'Fall risk', 'خطر الوقوع', 1, 'f', '/56'], ['trunk_control', 'Trunk control', 'After a stroke', 'بعد الجلطة', 1, 'f', '/100'], ['sts30', '30-second sit to stand', 'Leg strength', 'قوة الرجلين', 1, 'f', 'reps'], ['sts5', 'Five sit to stands', 'Leg strength, balance', 'قوة الرجلين والاتزان', 1, 'f', 's'],
    ['sixmwt', '6-minute walk', 'Walking fitness', 'لياقة المشي', 1, 'b', 'm'], ['borg', 'Borg breathlessness', 'Breathlessness', 'ضيق النفس', 1, 'b', '/10'], ['limb_girth', 'Limb girth', 'Swelling', 'التورم', 0, 's', 'cm'],
    ['babinski', 'Babinski', 'Central nerve lesion', 'إصابة عصبية مركزية', 0, 'r'], ['dvt', 'DVT score (Wells)', 'Clot in the leg', 'جلطة في الساق', 0, 'r'], ['pitting', 'Pitting oedema', 'Fluid in the leg', 'سوايل في الساق', 0, 'r']],
};
/** اختبارات المنطقة مرتبة بالنوع */
export const testsOf = (region) => (TESTS[region] || []).slice().sort((a, b) => TEST_TYPES.findIndex((t) => t[0] === a[5]) - TEST_TYPES.findIndex((t) => t[0] === b[5]));
export const testOf = (region, key) => (TESTS[region] || []).find((x) => x[0] === key);

export const PAIN_TYPES = [
  ['ache', 'Dull ache', 'ألم ثقيل'], ['sharp', 'Sharp', 'حاد'], ['burning', 'Burning', 'حارق'], ['throbbing', 'Throbbing', 'نابض'],
  ['shooting', 'Shooting', 'بيسمّع'], ['numbness', 'Numbness', 'تنميل'], ['tingling', 'Tingling', 'وخز'], ['stiffness', 'Stiffness', 'تيبّس'],
];
export const PAIN_PATTERNS = [['constant', 'Constant', 'مستمر'], ['intermittent', 'Comes and goes', 'متقطع'], ['movement', 'With movement only', 'مع الحركة فقط']];

export const FUNCTIONS = [
  ['walking', 'Walking', 'المشي'], ['stairs', 'Stairs', 'السلم'], ['sitting', 'Sitting', 'الجلوس'], ['standing', 'Standing', 'الوقوف'], ['sleep', 'Sleep', 'النوم'],
  ['dressing', 'Dressing', 'اللبس'], ['prayer', 'Prayer (kneeling, prostration)', 'الصلاة (الركوع والسجود)'], ['carrying', 'Lifting and carrying', 'الرفع والحمل'], ['work', 'Work or study', 'الشغل أو الدراسة'], ['sport', 'Sport', 'الرياضة'],
];
export const FUNCTION_LEVELS = [['4', 'No difficulty', 'بدون صعوبة'], ['3', 'Some difficulty', 'صعوبة بسيطة'], ['2', 'A lot of difficulty', 'صعوبة كبيرة'], ['1', 'Needs help', 'محتاج مساعدة'], ['0', 'Unable', 'مش قادر']];

export const SPINE_LEVELS = {
  neck: ['C0-C1', 'C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'T1', 'T2', 'T3', 'T4'],
  chest: ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10', 'T11', 'T12'],
  back: ['T10', 'T11', 'T12', 'L1', 'L2', 'L3', 'L4', 'L5', 'S1', 'SI (R)', 'SI (L)'],
};
export const SPINE_FINDINGS = [['hypo', 'Stiff', 'محدود'], ['hyper', 'Loose', 'زايد الحركة'], ['tender', 'Tender', 'مؤلم بالضغط'], ['spasm', 'Spasm', 'تقلص']];

export const GOAL_STATUS = [['open', 'In progress', 'شغالين عليه'], ['met', 'Met', 'اتحقق'], ['partly', 'Partly met', 'اتحقق جزئيًا'], ['dropped', 'Dropped', 'اتلغى']];

// بروفايلات بداية: بتضيف على اللي مكتوب وما بتمسحش حاجة. x = مفاتيح من EXERCISES
export const PROFILES = [
  { key: 'lbp', en: 'Mechanical low back pain', ar: 'ألم أسفل الظهر الميكانيكي', region: 'back', tests: ['slr', 'slump', 'prone_instability', 'faber'], x: ['pelvic_tilt', 'knee_to_chest', 'bridge', 'cat_camel', 'bird_dog'],
    problems: [['Back pain limits sitting', 'ألم الظهر بيحدد الجلوس', 'Sit 45 minutes with pain 3/10 or less', 'يجلس 45 دقيقة والألم 3/10 أو أقل', 4], ['Weak trunk control', 'ضعف التحكم في الجذع', 'Hold a plank 30 seconds without pain', 'يثبت في البلانك 30 ثانية بدون ألم', 6]] },
  { key: 'neck', en: 'Mechanical neck pain', ar: 'ألم الرقبة الميكانيكي', region: 'neck', tests: ['spurling', 'distraction', 'ultt1'], x: ['chin_tuck', 'neck_side_stretch', 'scap_squeeze', 'row_band'],
    problems: [['Neck movement is limited', 'حركة الرقبة محدودة', 'Turn the head fully to both sides without pain', 'يلف رقبته للجهتين بالكامل بدون ألم', 4], ['Pain at a desk', 'ألم مع الشغل على المكتب', 'Work 60 minutes with pain 2/10 or less', 'يشتغل 60 دقيقة والألم 2/10 أو أقل', 4]] },
  { key: 'rcrsp', en: 'Rotator cuff related shoulder pain', ar: 'ألم الكفة المدورة', region: 'shoulder', tests: ['neer', 'hawkins', 'painful_arc', 'empty_can', 'drop_arm', 'er_lag'], x: ['pendulum', 'er_band', 'row_band', 'wall_slide', 'scap_squeeze'],
    problems: [['Overhead reach is painful', 'رفع الذراع فوق الرأس مؤلم', 'Reach a high shelf with pain 2/10 or less', 'يوصل لرف عالي والألم 2/10 أو أقل', 6], ['Rotator cuff weakness', 'ضعف الكفة المدورة', 'External rotation strength 5/5', 'قوة الدوران الخارجي 5/5', 8]] },
  { key: 'frozen', en: 'Frozen shoulder', ar: 'تيبس الكتف', region: 'shoulder', tests: ['painful_arc', 'er_lag'], x: ['pendulum', 'wand_flexion', 'wall_slide', 'er_band'],
    problems: [['Shoulder range is limited', 'مدى حركة الكتف محدود', 'Flexion 150 degrees or more', 'رفع أمامي 150 درجة أو أكتر', 12], ['Pain disturbs sleep', 'الألم بيصحّيه من النوم', 'Sleep through the night', 'ينام الليل من غير ما يصحى من الألم', 6]] },
  { key: 'knee_oa', en: 'Knee osteoarthritis', ar: 'خشونة الركبة', region: 'knee', tests: ['effusion', 'joint_line', 'patellar_grind'], x: ['quad_set', 'slr', 'knee_ext_sit', 'mini_squat', 'sit_to_stand'],
    problems: [['Stairs are painful', 'السلم مؤلم', 'Climb one floor with pain 3/10 or less', 'يطلع دور واحد والألم 3/10 أو أقل', 6], ['Quadriceps weakness', 'ضعف عضلة الفخذ الأمامية', 'Stand up from a chair 5 times without using the arms', 'يقوم من الكرسي 5 مرات من غير ما يسند', 6]] },
  { key: 'acl', en: 'After ACL reconstruction', ar: 'بعد عملية الرباط الصليبي', region: 'knee', tests: ['effusion', 'lachman'], x: ['ankle_pump', 'quad_set', 'heel_slide', 'slr', 'mini_squat', 'single_leg'],
    problems: [['Knee does not straighten fully', 'الركبة مش بتتفرد بالكامل', 'Full extension, equal to the other side', 'فرد كامل زي الركبة التانية', 3], ['Quadriceps do not contract well', 'ضعف انقباض العضلة الأمامية', 'Straight leg raise with no lag', 'رفع الساق مفرودة من غير ثني في الركبة', 4]] },
  { key: 'ankle_sprain', en: 'Lateral ankle sprain', ar: 'التواء الكاحل', region: 'ankle', tests: ['ottawa', 'anterior_drawer_ankle', 'talar_tilt', 'squeeze'], x: ['ankle_pump', 'ankle_band', 'heel_raise', 'single_leg', 'calf_stretch'],
    problems: [['Poor balance on the injured side', 'ضعف الاتزان على الجهة المصابة', 'Single leg stance 30 seconds', 'يقف على رجل واحدة 30 ثانية', 4], ['Limited dorsiflexion', 'رفع القدم محدود', 'Equal to the other side', 'زي الناحية التانية', 4]] },
  { key: 'plantar', en: 'Plantar heel pain', ar: 'ألم كعب القدم', region: 'ankle', tests: ['windlass'], x: ['calf_stretch', 'heel_raise', 'towel_curl'],
    problems: [['First steps in the morning are painful', 'أول خطوات الصبح مؤلمة', 'First steps with pain 2/10 or less', 'أول خطوات والألم 2/10 أو أقل', 6]] },
  { key: 'stroke', en: 'Stroke, hemiparesis', ar: 'جلطة وضعف في ناحية', region: null, tests: [], x: ['bridge', 'sit_to_stand', 'knee_ext_sit', 'tandem', 'heel_raise'],
    problems: [['Needs help to stand up', 'محتاج مساعدة عشان يقوم', 'Stand up from a chair without help', 'يقوم من الكرسي من غير مساعدة', 6], ['Walking is unsafe', 'المشي مش آمن', 'Walk 50 metres with a stick, no help', 'يمشي 50 متر بعكاز من غير مساعدة', 8]] },
];

// [key, en, ar, مناطق, جرعة البداية {sets,reps,hold_s}]
export const EXERCISES = [
  ['quad_set', 'Quad set', 'شد العضلة الأمامية', ['knee'], [3, 10, 5]],
  ['heel_slide', 'Heel slide', 'سحب الكعب', ['knee', 'hip'], [3, 10, 0]],
  ['slr', 'Straight leg raise', 'رفع الساق مفرودة', ['knee', 'hip'], [3, 10, 3]],
  ['bridge', 'Bridge', 'الكوبري', ['back', 'hip'], [3, 12, 3]],
  ['clam', 'Clamshell', 'فتح الركبتين على الجنب', ['hip', 'knee', 'back'], [3, 12, 0]],
  ['side_abd', 'Side-lying leg raise', 'رفع الساق على الجنب', ['hip', 'knee'], [3, 12, 0]],
  ['prone_ext', 'Prone hip extension', 'رفع الساق على البطن', ['hip', 'back'], [3, 10, 2]],
  ['knee_ext_sit', 'Seated knee extension', 'فرد الركبة جالسًا', ['knee'], [3, 12, 3]],
  ['ham_curl', 'Standing hamstring curl', 'ثني الركبة واقفًا', ['knee'], [3, 12, 0]],
  ['mini_squat', 'Mini squat', 'سكوات بسيط', ['knee', 'hip'], [3, 10, 0]],
  ['sit_to_stand', 'Sit to stand', 'القيام من الكرسي', ['knee', 'hip'], [3, 8, 0]],
  ['step_up', 'Step up', 'طلوع درجة', ['knee', 'hip', 'ankle'], [3, 10, 0]],
  ['lunge', 'Lunge', 'الطعن للأمام', ['knee', 'hip'], [3, 8, 0]],
  ['heel_raise', 'Heel raise', 'رفع الكعبين', ['ankle', 'knee'], [3, 12, 0]],
  ['calf_stretch', 'Calf stretch at wall', 'إطالة السمانة على الحيطة', ['ankle'], [3, 1, 30]],
  ['ham_stretch', 'Hamstring stretch with strap', 'إطالة الخلفية بحزام', ['back', 'knee', 'hip'], [3, 1, 30]],
  ['single_leg', 'Single leg stance', 'الوقوف على رجل واحدة', ['ankle', 'knee', 'hip'], [3, 1, 30]],
  ['tandem', 'Heel-to-toe walking', 'المشي كعب في مشط', ['ankle'], [3, 10, 0]],
  ['ankle_pump', 'Ankle pump', 'تحريك القدم لفوق ولتحت', ['ankle', 'knee'], [3, 20, 0]],
  ['ankle_band', 'Ankle with band', 'مقاومة الكاحل بالأستك', ['ankle'], [3, 12, 0]],
  ['towel_curl', 'Towel curl with toes', 'لم الفوطة بصوابع الرجل', ['ankle'], [3, 10, 0]],
  ['pelvic_tilt', 'Pelvic tilt', 'إمالة الحوض', ['back'], [3, 10, 5]],
  ['knee_to_chest', 'Knee to chest', 'الركبة للصدر', ['back', 'hip'], [3, 5, 20]],
  ['cat_camel', 'Cat-camel', 'القطة والجمل', ['back', 'neck', 'chest'], [2, 10, 0]],
  ['bird_dog', 'Bird dog', 'رفع ذراع وساق عكس بعض', ['back'], [3, 8, 5]],
  ['child_pose', 'Child\'s pose', 'وضع السجود الممتد', ['back', 'shoulder', 'chest'], [3, 1, 30]],
  ['press_up', 'Prone press up', 'رفع الصدر على البطن', ['back'], [3, 10, 0]],
  ['plank', 'Plank on elbows', 'بلانك على الكوعين', ['back'], [3, 1, 20]],
  ['dead_bug', 'Dead bug', 'تبديل الذراع والساق على الظهر', ['back'], [3, 8, 0]],
  ['chin_tuck', 'Chin tuck', 'سحب الذقن للداخل', ['neck', 'head'], [3, 10, 5]],
  ['neck_side_stretch', 'Neck side stretch', 'إطالة جانب الرقبة', ['neck', 'head'], [3, 1, 30]],
  ['scap_squeeze', 'Shoulder blade squeeze', 'ضم لوحي الكتف', ['shoulder', 'neck', 'chest'], [3, 10, 5]],
  ['pendulum', 'Pendulum', 'البندول', ['shoulder'], [3, 20, 0]],
  ['wand_flexion', 'Lying arm raise with stick', 'رفع الذراعين بعصاية على الظهر', ['shoulder'], [3, 10, 0]],
  ['wall_slide', 'Wall slide', 'زحف الإيد على الحيطة', ['shoulder', 'chest'], [3, 10, 0]],
  ['er_band', 'External rotation with band', 'دوران خارجي بالأستك', ['shoulder'], [3, 12, 0]],
  ['row_band', 'Row with band', 'سحب الأستك للخلف', ['shoulder', 'neck', 'chest'], [3, 12, 0]],
  ['wall_pushup', 'Wall push-up', 'ضغط على الحيطة', ['shoulder', 'elbow', 'chest'], [3, 10, 0]],
  ['biceps_curl', 'Biceps curl', 'ثني الكوع بوزن', ['elbow'], [3, 12, 0]],
  ['wrist_stretch', 'Wrist extensor stretch', 'إطالة باسطات الرسغ', ['elbow', 'wrist'], [3, 1, 30]],
];
export const exerciseOf = (key) => EXERCISES.find((e) => e[0] === key);
export const exerciseRow = (key) => {
  const e = exerciseOf(key);
  if (!e) return null;
  const [sets, reps, hold] = e[4];
  return { k: key, name: nm(e), sets, reps, hold_s: hold || '', frequency: '', load: '', home: false };
};
export const exerciseName = (row) => (row?.k && exerciseOf(row.k) && [exerciseOf(row.k)[1], exerciseOf(row.k)[2]].includes(row.name) ? nm(exerciseOf(row.k)) : row?.name || '');
/** «3 × 10 · ثبات 5 ث · 2 كجم» */
export const dose = (r) => [
  r.sets || r.reps ? `${r.sets || 1} × ${r.reps || 1}` : '',
  r.hold_s ? T(`hold ${r.hold_s}s`, `ثبات ${r.hold_s} ث`) : '',
  r.load || '', r.frequency || '',
].filter(Boolean).join(' · ');

// مناطق خريطة الجسم: [key, en, ar, بجهتين؟]. شكلها ومكانها في bodyArt.js
export const ZONES = {
  front: [['head', 'Head', 'الرأس'], ['neck_front', 'Front of neck', 'الرقبة من قدام'], ['chest', 'Chest', 'الصدر'], ['abdomen', 'Abdomen', 'البطن'],
    ['shoulder_front', 'Front of shoulder', 'الكتف من قدام', 1], ['upper_arm', 'Upper arm', 'العضد', 1], ['elbow_front', 'Elbow crease', 'ثنية الكوع', 1], ['forearm', 'Forearm', 'الساعد', 1], ['hand', 'Wrist and hand', 'الرسغ واليد', 1],
    ['groin', 'Front of hip', 'الورك من قدام', 1], ['thigh_front', 'Front of thigh', 'الفخذ من قدام', 1], ['knee_front', 'Front of knee', 'الركبة من قدام', 1], ['shin', 'Shin', 'قصبة الساق', 1], ['foot_top', 'Ankle and foot', 'الكاحل والقدم', 1]],
  back: [['head_back', 'Back of head', 'خلف الرأس'], ['neck_back', 'Back of neck', 'الرقبة من ورا'], ['upper_back', 'Upper back', 'أعلى الظهر'], ['lower_back', 'Lower back', 'أسفل الظهر'],
    ['shoulder_back', 'Shoulder blade', 'لوح الكتف', 1], ['upper_arm_back', 'Back of upper arm', 'العضد من ورا', 1], ['elbow_back', 'Back of elbow', 'الكوع من ورا', 1], ['forearm_back', 'Back of forearm', 'الساعد من ورا', 1], ['hand_back', 'Back of hand', 'ظهر اليد', 1],
    ['buttock', 'Buttock', 'الألية', 1], ['thigh_back', 'Back of thigh', 'الفخذ من ورا', 1], ['knee_back', 'Back of knee', 'خلف الركبة', 1], ['calf', 'Calf', 'السمانة', 1], ['heel', 'Heel', 'الكعب', 1]],
};
export const zoneName = (key) => nm([...ZONES.front, ...ZONES.back].find((z) => z[0] === key));
export const sideName = (s) => (s === 'R' ? T('Right', 'يمين') : s === 'L' ? T('Left', 'شمال') : s === 'B' ? T('Both', 'الجهتين') : '');
