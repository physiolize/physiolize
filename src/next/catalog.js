// المحتوى الطبي الجاهز لشاشات التقييم والنوت والخطة.
//
// أسماء الاختبارات أسماء متعارف عليها، والمدى الطبيعي من قيم AAOS (والعمود القطني من AMA).
// ده مرجع للمقارنة، مش تشخيص: الأخصائي هو اللي بيقرر، وكل حاجة هنا بتتعدّل في الشاشة.
import { getLang } from '../lib/i18n.js';

export const T = (en, ar) => (getLang() === 'ar' ? ar : en);
/** الاسم من سطر شكله [key, en, ar] */
export const nm = (row) => (row ? T(row[1], row[2]) : '');

export const REGIONS = [
  ['neck', 'Neck', 'الرقبة'], ['shoulder', 'Shoulder', 'الكتف'], ['elbow', 'Elbow', 'الكوع'],
  ['wrist', 'Wrist and hand', 'الرسغ واليد'], ['back', 'Lower back', 'أسفل الظهر'], ['hip', 'Hip', 'الفخذ والحوض'],
  ['knee', 'Knee', 'الركبة'], ['ankle', 'Ankle and foot', 'الكاحل والقدم'],
];
export const regionName = (k) => nm(REGIONS.find((r) => r[0] === k));
export const SPINAL = ['neck', 'back'];

// [key, en, ar, normal°] — axial: الحركة مالهاش يمين وشمال
export const ROM = {
  neck: { axial: [['flexion', 'Flexion', 'ثني', 45], ['extension', 'Extension', 'مد', 45]],
    sided: [['side_flexion', 'Side flexion', 'ثني جانبي', 45], ['rotation', 'Rotation', 'دوران', 60]] },
  back: { axial: [['flexion', 'Flexion', 'ثني', 60], ['extension', 'Extension', 'مد', 25]],
    sided: [['side_flexion', 'Side flexion', 'ثني جانبي', 25]] },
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
  neck: [['deep_neck_flexors', 'Deep neck flexors', 'مثنيات الرقبة العميقة', 1], ['upper_trapezius', 'Upper trapezius', 'شبه المنحرفة العليا'], ['middle_trapezius', 'Middle trapezius', 'شبه المنحرفة الوسطى']],
  back: [['abdominals', 'Abdominals', 'عضلات البطن', 1], ['back_extensors', 'Back extensors', 'باسطات الظهر', 1], ['gluteus_maximus', 'Gluteus maximus', 'الألوية الكبرى'], ['gluteus_medius', 'Gluteus medius', 'الألوية الوسطى']],
  shoulder: [['deltoid', 'Deltoid', 'الدالية'], ['supraspinatus', 'Supraspinatus', 'فوق الشوكة'], ['external_rotators', 'External rotators', 'المدورات الخارجية'], ['subscapularis', 'Subscapularis', 'تحت الكتف'], ['serratus_anterior', 'Serratus anterior', 'المسننة الأمامية']],
  elbow: [['biceps', 'Biceps', 'ذات الرأسين'], ['triceps', 'Triceps', 'ثلاثية الرؤوس']],
  wrist: [['wrist_extensors', 'Wrist extensors', 'باسطات الرسغ'], ['wrist_flexors', 'Wrist flexors', 'مثنيات الرسغ'], ['grip', 'Grip', 'القبضة']],
  hip: [['iliopsoas', 'Hip flexors', 'مثنيات الفخذ'], ['gluteus_maximus', 'Gluteus maximus', 'الألوية الكبرى'], ['gluteus_medius', 'Gluteus medius', 'الألوية الوسطى'], ['adductors', 'Adductors', 'المقربات']],
  knee: [['quadriceps', 'Quadriceps', 'الفخذ الأمامية'], ['hamstrings', 'Hamstrings', 'الفخذ الخلفية'], ['gluteus_medius', 'Gluteus medius', 'الألوية الوسطى']],
  ankle: [['tibialis_anterior', 'Tibialis anterior', 'الظنبوبية الأمامية'], ['calf', 'Calf', 'السمانة'], ['peroneals', 'Peroneals', 'الشظوية'], ['tibialis_posterior', 'Tibialis posterior', 'الظنبوبية الخلفية']],
};

// اسم الاختبار ثابت باللغتين؛ اللي بيتترجم هو «بيفحص إيه». axial = من غير جهة
export const TESTS = {
  neck: [['spurling', 'Spurling', 'Nerve root', 'جذر العصب'], ['distraction', 'Cervical distraction', 'Nerve root', 'جذر العصب', 1], ['ultt1', 'ULTT (median)', 'Median nerve', 'العصب الأوسط'], ['flexion_rotation', 'Flexion-rotation test', 'C1-C2', 'حركة C1-C2'], ['sharp_purser', 'Sharp-Purser', 'Upper cervical stability', 'ثبات أعلى الرقبة', 1]],
  back: [['slr', 'Straight leg raise (SLR)', 'Nerve root L5-S1', 'جذر العصب L5-S1'], ['crossed_slr', 'Crossed SLR', 'Disc herniation', 'انزلاق غضروفي'], ['slump', 'Slump', 'Neural tension', 'شد عصبي'], ['femoral_stretch', 'Femoral nerve stretch', 'L2-L4', 'جذور L2-L4'], ['prone_instability', 'Prone instability', 'Lumbar instability', 'عدم ثبات قطني', 1], ['faber', 'FABER', 'Hip or SI joint', 'الفخذ أو المفصل العجزي'], ['thigh_thrust', 'Thigh thrust', 'SI joint', 'المفصل العجزي'], ['si_compression', 'SI compression', 'SI joint', 'المفصل العجزي', 1]],
  shoulder: [['neer', 'Neer', 'Subacromial pain', 'ألم تحت الأخرم'], ['hawkins', 'Hawkins-Kennedy', 'Subacromial pain', 'ألم تحت الأخرم'], ['painful_arc', 'Painful arc', 'Rotator cuff', 'الكفة المدورة'], ['empty_can', 'Empty can (Jobe)', 'Supraspinatus', 'فوق الشوكة'], ['drop_arm', 'Drop arm', 'Rotator cuff tear', 'قطع الكفة المدورة'], ['er_lag', 'External rotation lag', 'Rotator cuff tear', 'قطع الكفة المدورة'], ['lift_off', 'Lift-off', 'Subscapularis', 'تحت الكتف'], ['speed', 'Speed', 'Biceps tendon', 'وتر ذات الرأسين'], ['apprehension', 'Apprehension', 'Anterior instability', 'عدم ثبات أمامي'], ['sulcus', 'Sulcus sign', 'Inferior instability', 'عدم ثبات سفلي'], ['cross_body', 'Cross-body adduction', 'AC joint', 'المفصل الأخرمي'], ['obrien', 'O\'Brien', 'Labrum', 'الشفا الغضروفية']],
  elbow: [['cozen', 'Cozen', 'Lateral elbow pain', 'ألم الكوع الخارجي'], ['mill', 'Mill', 'Lateral elbow pain', 'ألم الكوع الخارجي'], ['golfer', 'Medial epicondyle test', 'Medial elbow pain', 'ألم الكوع الداخلي'], ['valgus_elbow', 'Valgus stress', 'Ulnar collateral ligament', 'الرباط الزندي'], ['tinel_elbow', 'Tinel at elbow', 'Ulnar nerve', 'العصب الزندي']],
  wrist: [['phalen', 'Phalen', 'Carpal tunnel', 'النفق الرسغي'], ['tinel_wrist', 'Tinel at wrist', 'Carpal tunnel', 'النفق الرسغي'], ['carpal_compression', 'Carpal compression (Durkan)', 'Carpal tunnel', 'النفق الرسغي'], ['finkelstein', 'Finkelstein', 'De Quervain', 'دي كيرفان'], ['watson', 'Watson', 'Scapholunate stability', 'ثبات الرسغ'], ['froment', 'Froment', 'Ulnar nerve', 'العصب الزندي']],
  hip: [['faber', 'FABER', 'Hip or SI joint', 'الفخذ أو المفصل العجزي'], ['fadir', 'FADIR', 'Impingement or labrum', 'انحشار أو شفا'], ['thomas', 'Thomas', 'Hip flexor length', 'طول مثنيات الفخذ'], ['ober', 'Ober', 'ITB length', 'طول الشريط الحرقفي'], ['trendelenburg', 'Trendelenburg', 'Gluteus medius', 'الألوية الوسطى'], ['log_roll', 'Log roll', 'Joint irritability', 'تهيج المفصل']],
  knee: [['lachman', 'Lachman', 'ACL', 'الرباط الصليبي الأمامي'], ['anterior_drawer_knee', 'Anterior drawer', 'ACL', 'الرباط الصليبي الأمامي'], ['pivot_shift', 'Pivot shift', 'ACL', 'الرباط الصليبي الأمامي'], ['posterior_drawer', 'Posterior drawer', 'PCL', 'الرباط الصليبي الخلفي'], ['valgus_knee', 'Valgus stress', 'MCL', 'الرباط الداخلي'], ['varus_knee', 'Varus stress', 'LCL', 'الرباط الخارجي'], ['mcmurray', 'McMurray', 'Meniscus', 'الغضروف الهلالي'], ['thessaly', 'Thessaly', 'Meniscus', 'الغضروف الهلالي'], ['joint_line', 'Joint line tenderness', 'Meniscus', 'الغضروف الهلالي'], ['patellar_apprehension', 'Patellar apprehension', 'Patellar instability', 'عدم ثبات الرضفة'], ['patellar_grind', 'Patellar grind (Clarke)', 'Patellofemoral pain', 'ألم الرضفة'], ['effusion', 'Effusion (sweep)', 'Joint swelling', 'تورم المفصل']],
  ankle: [['anterior_drawer_ankle', 'Anterior drawer', 'ATFL', 'الرباط الشظوي الأمامي'], ['talar_tilt', 'Talar tilt', 'CFL', 'الرباط الشظوي العقبي'], ['squeeze', 'Squeeze', 'Syndesmosis', 'الرباط العلوي'], ['er_stress', 'External rotation stress', 'Syndesmosis', 'الرباط العلوي'], ['thompson', 'Thompson', 'Achilles rupture', 'قطع وتر أكيلس'], ['windlass', 'Windlass', 'Plantar fascia', 'اللفافة الأخمصية'], ['ottawa', 'Ottawa ankle rules', 'Need for X-ray', 'الحاجة لأشعة']],
};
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
  ['cat_camel', 'Cat-camel', 'القطة والجمل', ['back', 'neck'], [2, 10, 0]],
  ['bird_dog', 'Bird dog', 'رفع ذراع وساق عكس بعض', ['back'], [3, 8, 5]],
  ['child_pose', 'Child\'s pose', 'وضع السجود الممتد', ['back', 'shoulder'], [3, 1, 30]],
  ['press_up', 'Prone press up', 'رفع الصدر على البطن', ['back'], [3, 10, 0]],
  ['plank', 'Plank on elbows', 'بلانك على الكوعين', ['back'], [3, 1, 20]],
  ['dead_bug', 'Dead bug', 'تبديل الذراع والساق على الظهر', ['back'], [3, 8, 0]],
  ['chin_tuck', 'Chin tuck', 'سحب الذقن للداخل', ['neck'], [3, 10, 5]],
  ['neck_side_stretch', 'Neck side stretch', 'إطالة جانب الرقبة', ['neck'], [3, 1, 30]],
  ['scap_squeeze', 'Shoulder blade squeeze', 'ضم لوحي الكتف', ['shoulder', 'neck'], [3, 10, 5]],
  ['pendulum', 'Pendulum', 'البندول', ['shoulder'], [3, 20, 0]],
  ['wand_flexion', 'Lying arm raise with stick', 'رفع الذراعين بعصاية على الظهر', ['shoulder'], [3, 10, 0]],
  ['wall_slide', 'Wall slide', 'زحف الإيد على الحيطة', ['shoulder'], [3, 10, 0]],
  ['er_band', 'External rotation with band', 'دوران خارجي بالأستك', ['shoulder'], [3, 12, 0]],
  ['row_band', 'Row with band', 'سحب الأستك للخلف', ['shoulder', 'neck'], [3, 12, 0]],
  ['wall_pushup', 'Wall push-up', 'ضغط على الحيطة', ['shoulder', 'elbow'], [3, 10, 0]],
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

// خريطة الجسم: [key, en, ar, cx, cy, rx, ry, بجهتين؟] — المكان على جهة شمال الصورة
export const ZONES = {
  front: [['head', 'Head', 'الرأس', 50, 14, 10, 12], ['neck_front', 'Front of neck', 'الرقبة من قدام', 50, 31, 5, 5], ['chest', 'Chest', 'الصدر', 50, 51, 12, 11], ['abdomen', 'Abdomen', 'البطن', 50, 75, 12, 12],
    ['shoulder_front', 'Front of shoulder', 'الكتف من قدام', 33, 42, 7, 7, 1], ['upper_arm', 'Upper arm', 'العضد', 27, 59, 5, 11, 1], ['elbow_front', 'Elbow crease', 'ثنية الكوع', 23, 75, 5, 5, 1], ['forearm', 'Forearm', 'الساعد', 20, 90, 4.5, 10, 1], ['hand', 'Wrist and hand', 'الرسغ واليد', 16, 108, 5, 8, 1],
    ['groin', 'Groin and hip', 'الحوض من قدام', 42, 95, 7.5, 8, 1], ['thigh_front', 'Front of thigh', 'الفخذ من قدام', 41, 119, 7.5, 16, 1], ['knee_front', 'Front of knee', 'الركبة من قدام', 41, 143, 7, 7.5, 1], ['shin', 'Shin', 'قصبة الساق', 41, 165, 5.5, 14, 1], ['foot_top', 'Ankle and foot', 'الكاحل والقدم', 39, 188, 7, 8.5, 1]],
  back: [['head_back', 'Back of head', 'خلف الرأس', 50, 14, 10, 12], ['neck_back', 'Back of neck', 'الرقبة من ورا', 50, 31, 5, 5], ['upper_back', 'Upper back', 'أعلى الظهر', 50, 50, 9, 11], ['lower_back', 'Lower back', 'أسفل الظهر', 50, 76, 11, 11],
    ['shoulder_back', 'Shoulder blade', 'لوح الكتف', 34, 44, 7, 9, 1], ['upper_arm_back', 'Back of upper arm', 'العضد من ورا', 26, 61, 4.5, 11, 1], ['elbow_back', 'Back of elbow', 'الكوع من ورا', 22, 77, 4.5, 5, 1], ['forearm_back', 'Back of forearm', 'الساعد من ورا', 19, 91, 4.5, 9, 1], ['hand_back', 'Back of hand', 'ظهر اليد', 15, 108, 5, 8, 1],
    ['buttock', 'Buttock', 'الألية', 41, 96, 8, 8.5, 1], ['thigh_back', 'Back of thigh', 'الفخذ من ورا', 41, 120, 7.5, 15, 1], ['knee_back', 'Back of knee', 'خلف الركبة', 41, 142, 6.5, 7, 1], ['calf', 'Calf', 'السمانة', 41, 164, 6.5, 14, 1], ['heel', 'Heel', 'الكعب', 40, 188, 6, 8, 1]],
};
export const zoneName = (key) => nm([...ZONES.front, ...ZONES.back].find((z) => z[0] === key));
export const sideName = (s) => (s === 'R' ? T('Right', 'يمين') : s === 'L' ? T('Left', 'شمال') : s === 'B' ? T('Both', 'الجهتين') : '');
