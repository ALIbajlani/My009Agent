# هيكلية العمل — MySubAgent (الوكيل 009)

الحالة بعد الإصلاح والتنظيف · 2026-12-20

---

## 1. الفكرة في سطرين

Claude Code هو العقل، وهذا المشروع هو النظام الذي يديره: يستقبل الطلبات، ويفرض خطة ثم موافقة ثم بناء ثم مراجعة، ويعرض ما يجري.

## 2. المخطط العام

```
                 ┌────────────────────────────┐
   المستخدم ───► │ لوحة التحكم 127.0.0.1:4317 │
                 │ ui/server.js               │
                 └─────────────┬──────────────┘
                               │ يكتب
                               ▼
                 .agent/state/requests.json ◄──── tools/requests.js
                     │         │                        ▲
          يقرأ       │         │ يقرأ                   │
        ┌────────────┘         ▼                        │
        ▼                 tools/worker.js        جلسة Claude Code
   companion/             │  route.js ► النموذج          │
   (رفيق سطح المكتب)      │  claude -p ► بناء ومراجعة    │ الخطافات
        ▲                 ▼                              ▼
        │           مشروعك: فرع agent/<id>        .agent/hooks/*.js
        └──────────── .agent/state/events.jsonl ◄────────┘
```

## 3. شجرة المشروع

```
MySubAgent/
├── CLAUDE.md                 قواعد كل جلسة (أقسام منها تولّدها اللوحة)
├── AGENT_GUIDE.md            دليل الاستخدام
├── AgentName.txt             اسم الوكيل
├── install-agent.bat         تثبيت الوكيل في مشروع آخر
├── node-agent009.cmd         تشغيل بـ Node 24
├── .gitignore
├── .claude/settings.json     الخطافات والصلاحيات
├── .agent/
│   ├── hooks/                يعمل تلقائياً
│   │   ├── requests-inbox.js      يمرر الوضع والطلبات للجلسة
│   │   ├── post-file-edit.js      يحدّث خريطة الكود
│   │   ├── pre-commit-check.js    يفحص التوافق قبل الحفظ
│   │   ├── notify-done.js         تنبيه انتهاء المهمة
│   │   └── companion-events.js    يغذّي الرفيق
│   ├── modes/                plan · code · execute
│   ├── skills/               7 إجراءات عمل
│   ├── prompts/              قواعد البناء والمراجعة وتخطيط المهام
│   ├── state/                agent.json و hooks.json (والباقي سجلات محلية)
│   ├── tools/
│   │   ├── requests.js                  إدارة الطلبات
│   │   ├── worker.js                    البناء والمراجعة والإنهاء
│   │   ├── route.js                     اختيار النموذج
│   │   ├── task-planner.js              مسودة خطة مهام
│   │   ├── task-decomposer.js           التحقق من المهام وترتيبها
│   │   ├── safe-scheduler.js            موجات بلا تعارض ملفات
│   │   ├── staged-parallel-integration.js   التنفيذ المتوازي
│   │   ├── isolated-worktree-manager.js     نسخ git معزولة
│   │   ├── worktree-file-guard.js           منع التعديل خارج المسموح
│   │   ├── async-claude-runner.js           تشغيل Claude بمهلة وحدود
│   │   ├── graph-deps.js                    اعتماديات الملفات
│   │   ├── install-agent.js                 المثبّت
│   │   └── run-worker.bat                   للجدولة
│   └── ui/                   server.js · index.html · dashboard.html · telemetry.js · css · test/
├── companion/                تطبيق Electron
│   ├── src/main/             النافذة، الأحداث، الحالة، الحركة، الإعدادات
│   ├── src/preload/          جسر آمن
│   ├── src/renderer/         رسم Three.js وتحريك الشخصيات والأصوات
│   ├── src/shared/events.js  عقد الأحداث
│   ├── assets/characters/    CuteBot · BattleDroid · ToonTrooper
│   └── test/
├── tests/                    اختبار مشغّل Claude
└── graphify-out/             خريطة الكود (تُولَّد محلياً)
```

## 4. دورة العمل

```
pending ──(الوكيل يكتب PLAN.md)──► awaiting_approval
        ──(زر الموافقة)──────────► approved
        ──(worker run-once)──────► running ──► built
        ──(worker review)────────► reviewed (OK / BLOCKER)
        ──(worker finish)────────► done
```

| الخطوة | من ينفذها | الأمر |
|---|---|---|
| إرسال الطلب | أنت | من اللوحة |
| كتابة الخطة | جلسة Claude | `requests.js plan <id> <مجلد>` |
| الموافقة | أنت | من اللوحة |
| البناء | العامل | `worker.js run-once` |
| المراجعة | العامل (Opus) | `worker.js review <id>` |
| الحفظ | العامل | `worker.js finish <id>` |
| الدمج | أنت | `git merge` |

اختياري: `plan-tasks <id>` يقسم المشروع إلى مهام، و`parallel-build <id>` ينفذها متوازية (يحتاج Node 18 أو أحدث).

## 5. الكود الأساسي

مقتطفات من الملفات نفسها. الكود الكامل في المسارات المذكورة.

### 5.1 لا يُحفظ إلا ما رُوجع — `.agent/tools/worker.js`

```js
// عند المراجعة: الشجرة تُحسب في نسخة مؤقتة من الفهرس، فلا يتغيّر فهرس المشروع
var reviewedTree = request.parallelStaged ? '' : workTree(folder);

// عند الإنهاء
git(folder, ['add', '-A']);
if (!request.reviewedTree || git(folder, ['write-tree']).out !== request.reviewedTree) {
  die('Files changed after the review. Run: node .agent/tools/worker.js review ' + id, 3);
}
```

### 5.2 حكم المراجعة — `.agent/core/review/review-result.js`

```js
var firstLine = (body.match(/^\s*VERDICT:\s*(OK|BLOCKER)\b/) || [])[1];
var json = jsonPart(body, Boolean(firstLine));
if (json === null) {
  return firstLine ? { verdict: firstLine, format: 'legacy_first_line' } : none('...');
}
// كتلة json: يجب أن تكون صالحة، وأن توافق السطر الأول، وألا تناقض نفسها. غير ذلك: NONE
```

### 5.3 اختيار النموذج — `.agent/tools/route.js`

```js
if (CRITICAL_TOPICS.test(text)) { points += 4; }
if (COMPLEX_TOPICS.test(text)) { points += 2; }
if (LARGE_SCOPE.test(text)) { points += 2; }
if (files > 10) { points += 3; } else if (files >= 4) { points += 2; } else if (files > 1) { points += 1; }
// ...
var tier = points <= 1 ? 'haiku' : (points <= 3 ? 'sonnet' : 'opus');
```

### 5.4 ملف الطلبات لا يُمسح عند تلفه — `.agent/ui/server.js`

```js
function readRequests() {
  if (!fs.existsSync(FILES.requests)) { return []; }
  var stored = readJson(FILES.requests, null);
  if (!Array.isArray(stored)) { throw httpError(500, 'requests.json is not a valid JSON list. ...'); }
  return stored;
}
```

### 5.5 فحص الـ commit — `.agent/hooks/pre-commit-check.js`

```js
if (payload.tool_name !== 'Bash' && payload.tool_name !== 'PowerShell') { return; }
var commit = command.match(/\bgit((?:\s+-[Cc]\s+(?:"[^"]*"|'[^']*'|\S+))*)\s+commit\b/);
if (!commit) { return; }
```

خطأ واحد يعني رمز خروج `2` ومنع الحفظ. ويُستثنى `.agent/` و`companion/`.

## 6. الخطافات

| الحدث | الملف |
|---|---|
| SessionStart · UserPromptSubmit | `requests-inbox.js` |
| PreToolUse (`Bash\|PowerShell`) | `pre-commit-check.js` |
| PostToolUse (`Edit\|Write\|MultiEdit`) | `post-file-edit.js` |
| Stop | `notify-done.js` |
| UserPromptSubmit · PreToolUse · Notification · Stop | `companion-events.js` |

## 7. الرفيق

```
events.jsonl + requests.json
   └► agent-events.js        يقرأ الجديد فقط
      └► state-controller.js  يقرر الحالة
         └► main.js           النافذة والقائمة
            └► bridge.js      جسر محدود
               └► app.js ► character.js ► animator.js ► scene.js
```

الحالات: جاهز، يفكر، يعمل، يكتب، ينتظر، نجح، خطأ، يحتاج تدخلك، نائم. النجاح لا يظهر إلا لمهمة رآها تعمل ثم اكتملت.

## 7.1 الذاكرة (المرحلة 1)

مجلد `.agent/memory/` يحفظ ما يتعلمه الوكيل. البيانات خاصة بالجهاز ولا تدخل git.

```
مراجعة BLOCKER أو فحص فاشل
        │  memory-distiller.js (Haiku بلا أدوات، أو بلا نموذج للفحص)
        ▼
  lessons.jsonl ──(تكرر مرتين)──▶ proposals.json
                                      │  أنت تعتمد أو ترفض في تبويب «الذاكرة»
                                      ▼
                               decisions.jsonl (موقّع)
                                      │  أعلى 5 قواعد تطابق النطاق
                    ┌─────────────────┴─────────────────┐
                    ▼                                   ▼
        requests-inbox.js (الجلسة)            worker.js (رسالة البناء)
```

| الملف | الدور |
|---|---|
| `.agent/tools/memory.js` | قراءة القرارات والتحقق من التوقيع، مطابقة النطاق، نص القواعد، قراءة وكتابة الدروس والاقتراحات |
| `.agent/tools/memory-distiller.js` | يحوّل المراجعة المرفوضة أو الفحص الفاشل إلى درس، والدرس المتكرر إلى اقتراح |
| `.agent/prompts/distill-rules.md` | القواعد الثابتة لنموذج الاستخلاص |
| `.agent/ui/server.js` | الكاتب الوحيد للقرارات، وصاحب مفتاح التوقيع ورابط الجلسة |

الضوابط:

- الدروس لا تُرسل للوكيل أبداً. تُرسل القرارات الموقّعة فقط.
- المفتاح في `~/.agent009/memory.key` خارج المشروع. السطر غير الموقّع يُتجاهل ويظهر عدده في اللوحة.
- الموافقة على خطة أو قاعدة تحتاج رابط الجلسة الذي يطبعه الخادم في نافذته عند التشغيل.
- القاعدة التي تذكر الدمج أو الدفع أو الإعدادات أو تجاوز فحص تُرفض.
- القرار ينتهي بعد 90 يوماً افتراضياً، ويظهر عليه «لم تمنع التكرار» إن عاد خطؤه بعد اعتماده.
- `route.js` يرفع صعوبة المهمة درجة واحدة إن كان ملفها صاحب درس متكرر.
- `CLAUDE.md` لا يتغير، فالكاش يبقى ثابتاً.

## 7.2 آلة الحالات (V2، المرحلة 01B)

كل تغيير في حالة الطلب يمر من مكان واحد: `.agent/tools/lifecycle.js`. اللوحة و`requests.js` والعامل يستدعونه، وهو يطلب من `.agent/core/state-machine/` انتقالاً مسمّى مع دليله (بصمة الخطة، رقم التنفيذ، هوية الناتج، هوية ما رُوجع).

- الانتقال غير المسموح يُرفض مع سببه، ولا يُكتب شيء.
- الكتابة في `requests.json` تتم تحت قفل وبملف مؤقت ثم إعادة تسمية.
- كل انتقال مقبول يُسجَّل في `.agent/state/transition-events.jsonl`.
- الحقل `status` القديم باقٍ كعرض توافقي، وبجانبه أربعة محاور: سير العمل، التنفيذ، المراجعة، الدمج.
- خطة تغيّر ملفها بعد الموافقة لا تُبنى. والطلب الجاري لا يُحذف.
- السجلات القديمة المنتهية (`done`) تبقى كما هي للقراءة فقط.

## 7.3 توحيد مساري البناء (V2، المرحلة 01C)

البناء التسلسلي (`run-once`) والمتوازي (`parallel-build`) يتبعان الآن السياسات نفسها من `.agent/core/execution/policy.js`:

- سطر الخطة المعتمدة والقواعد المعتمدة من الذاكرة في رسالة كل مهمة.
- إعادة محاولة واحدة بنموذج أقوى عند فشل المهمة.
- نتيجة تنفيذ موحّدة (`executionResult`) تُحفظ مع الطلب، في النجاح والفشل.
- بعد البناء المتوازي تُحذف مجلدات العمل المؤقتة وفروع `agent009/*`، ويبقى فرع الطلب `agent/<id>`.

## 7.4 فحص الجودة الموحّد (V2، المرحلة 01D)

المساران يشغّلان الفحص نفسه من `.agent/core/quality/quality-adapter.js` عندما يحمل الطلب `taskCheck`:

- `npm-test` يشغّل `npm test`، و`node-test` يشغّل `node --test`. الأمر ثابت ولا يكتبه النموذج.
- النتيجة واحدة من خمس: `PASS`، `FAIL`، `SKIPPED`، `NOT_APPLICABLE`، `ERROR`. الفحص الذي لم يُشغَّل (`SKIPPED`) لا يُحسب نجاحاً.
- `FAIL` و`ERROR` يوقفان المهمة. عند `FAIL` تُجرى محاولة إصلاح واحدة بنموذج أقوى ثم يُعاد الفحص.
- في البناء المتوازي يعمل الفحص داخل مجلد عمل المهمة قبل حفظها، ويستعمل `node_modules` المشروع الأصلي.
- نتيجة كل مهمة تُحفظ في `executionResult.quality`، وسجلّ الفحص في `.agent/state/runs/<id>-<task>-check.log`.
- البناء الذي أوقفه الفحص يحمل رمز الخطأ `QUALITY_FAILED`.

### نوع المشروع والفحص النهائي (V2، المرحلة 05)

`core/quality/profiles.js` يحدد نوع المشروع من ملفاته: `spfx` أو `react` أو `nodejs` أو `python` أو `base`. بعد آخر مهمة يُفحص الناتج كله:

| الفحص | متى يعمل |
|---|---|
| `projectCheck` | الفحص الذي اختاره المشغّل في `taskCheck`، وإن لم يختر فـ`npm test` إذا كان للمشروع سكربت اختبار حقيقي وحزمه مثبّتة. غير ذلك يُسجَّل «متخطّى». |
| `compat` | لمشاريع SPFx فقط: قواعد ES5 و React 15 و IE11 على الملفات التي غيّرها البناء. |

البناء المتوازي يفحص الناتج المدموج قبل إنشاء فرع الطلب، فإن فشل لا يُنشأ الفرع. فشل أي فحص يوقف الطلب برمز `QUALITY_FAILED`.

## 7.5 الخطط والمراجعات (V2، المرحلة 01E)

- **معايير القبول:** قائمة تحت عنوان `## Acceptance Criteria` في ملف الخطة. تُحفظ مع الطلب عند الموافقة (`acceptanceCriteria`) وتُرسل للمراجع ليجيب عن كل معيار. فحصها آلياً مقابل الكود مؤجّل للمرحلة 05.
- **نتيجة مراجعة منظَّمة:** المراجع يبدأ بسطر `VERDICT:` ثم الملاحظات ثم كتلة `json` فيها الحكم والملخص والمشاكل والمعايير. الصيغة القديمة (السطر الأول فقط) ما زالت مقبولة.
- **المراجعة غير الموثوقة لا تمرّ أبداً:** JSON تالف، أو كتلة تخالف السطر الأول، أو حكم `OK` مع مشكلة حاجبة أو معيار غير محقَّق، كلها تعطي `NONE` وحالة مراجعة `error`، والإنهاء يُرفض.
- **سجلّ المراجعة:** نص المراجعة في `.agent/state/reviews/<id>.md`، ونتيجتها مع هوية ما رُوجع (شجرة أو كوميت) في `.agent/state/reviews/<id>.json`.
- **المراجعة لا تغيّر مشروعك:** شجرة الملفات تُحسب في نسخة مؤقتة من فهرس git، فيبقى الفهرس الحقيقي كما هو، والملفات الجديدة تظهر في المراجعة.
- **إصدارات الخطة وبوابتها** موجودة في آلة الحالة منذ 01B: كل تقديم إصدار جديد، والخطة المرفوضة أو التي تغيّرت بعد الموافقة لا تُبنى.

## 7.6 الفحص الذاتي (V2، المرحلة 01F)

`node .agent/tools/doctor.js` يفحص ولا يكتب شيئاً: إصدار Node، توفّر git وأمر claude، وجود سكربتات الـ hooks المسجّلة، قابلية قراءة ملف الطلبات، الطلبات غير المفهومة، والبناء العالق أكثر من ساعتين. يخرج بالرمز 0 عند الجاهزية (التحذيرات مسموحة) و1 عند وجود فشل. أضف `--json` لمخرجات منظَّمة.

## 7.7 قاعدة البيانات (V2، المرحلة 02)

- الطلبات تُحفظ في `.agent/state/agent009.db` (SQLite المدمج في Node 24، بلا مكتبة خارجية): جدول للطلبات وجدول لأحداث الانتقال.
- `requests.json` صار نسخة مرآة تُكتب بعد كل تغيير، وتقرؤها الـ hooks واللوحة كما كانت.
- إذا تغيّر `requests.json` من الخارج تؤخذ نسخة احتياطية منه في `.agent/state/backup/` ثم يُدخَل إلى القاعدة. وإذا كان تالفاً يُرفض التغيير ولا يُمَس شيء.
- أول تعديل على طلب بعد هذه المرحلة يرحّل الملف القديم كاملاً بعد نسخه احتياطياً.
- `server.js` و`requests.js` و`worker.js` إذا شُغّلت بـ Node قديم تعيد تشغيل نفسها بـ Node الذي يسمّيه `node-agent009.cmd`، فالأوامر التي تكتبها لم تتغيّر.
- `node .agent/tools/db.js status` يفحص سلامة القاعدة، و`export` يطبع الطلبات المخزّنة.

## 7.8 الاستعادة بعد الانقطاع (V2، المرحلة 03)

**من لوحة التحكم (جزء من المرحلة 08):** بطاقة كل طلب تعرض إصدار الخطة، معايير القبول مع حكم المراجع على كل معيار، فحوص الجودة، ملخص المراجعة وملاحظاتها، وسبب الانقطاع. وفيها أزرار «إيقاف مؤقت» و«استكمال البناء» و«إلغاء الطلب». الأزرار ترسل `POST /api/requests/<id>/control` (تحتاج جلسة اللوحة مثل الموافقة على الخطة)، والخادم يشغّل أوامر `worker.js` نفسها، فلا توجد قواعد ثانية.

أوامر جديدة في `worker.js`:

| الأمر | ماذا يفعل |
|---|---|
| `recover` | يجد البناء الذي مات عامله ويعلّمه «منقطع» مع السبب. لا يعيد تشغيل شيء. |
| `resume <id>` | يكمل بناءً متوقفاً أو منقطعاً بعد المهام المنجزة، لا من الصفر. |
| `pause <id>` | يطلب إيقاف البناء؛ العامل يتوقف بعد المهمة الجارية. |
| `cancel <id>` | يلغي الطلب. الفرع والملفات تبقى. |
| `status <id>` | يطبع الحالات الأربع والمهام المنجزة وهل العامل حي. |

البناء المنقطع أو المتوقف لا يلتقطه `run-once` تلقائياً؛ يُستكمل بأمر `resume` فقط. البناء المتوازي لا يُستكمل من منتصفه بل يُعاد كاملاً.

## 7.9 ميزانية الطلب (V2، المرحلة 06)

`core/budget/budget.js` يحدّ عدد استدعاءات النموذج لكل طلب. الحد يأتي من الطلب (`budget.maxModelCalls`) أو من `.agent/state/budget.json` لكل الطلبات، ولا حد افتراضياً. قبل كل مهمة في البناء التسلسلي يُفحص العدد:

- عند 80% يُكتب حدث `budget.warning`.
- عند بلوغ الحد يتوقف البناء مؤقتاً قبل المهمة التالية، ويُكتب `budget.exceeded` وسبب التوقف في `budgetStop`.
- `worker.js budget <id> <عدد>` يرفع الحد (0 = بلا حد)، ثم `resume` يكمل.

## 8. التشغيل

| المطلوب | الأمر |
|---|---|
| لوحة التحكم | `node .agent/ui/server.js` ثم افتح الرابط المطبوع (فيه `?k=`) |
| مراقبة الطلبات | `node .agent/tools/requests.js watch` |
| الرفيق | `companion\start-companion.bat` |
| معاينة الرفيق | `node companion/scripts/start.js --demo` |
| تثبيت في مشروع | `install-agent.bat` |
| خريطة الكود | `graphify update .` |

بعد نسخة جديدة من المستودع: `npm install` داخل `companion/`.

## 9. الاختبارات

على Node 20:

| المجموعة | التشغيل | النتيجة |
|---|---|---|
| الوكيل | `node .agent/ui/test/<ملف>.test.js` و`tests/` | 28 ملفاً ناجحاً، مع `tests/contracts` و`tests/state-machine` |
| الرفيق | `node companion/test/run-all.js` | 69 ناجحاً |

على Node 8 تفشل اختبارات المتوازي و`runner-hardening`.

## 10. ما بقي مفتوحاً

1. **الموافقة محمية جزئياً:** نقطة الموافقة في اللوحة تحتاج رابط الجلسة، والقرارات موقّعة. لكن الوكيل يعمل بحساب Windows نفسه، فأمر متعمد يستطيع تعديل ملف الطلبات مباشرة أو قراءة المفتاح.
2. **المسار المتوازي** لا يشغّل فحص الجودة ولا يعيد المحاولة.
3. **فاحص التوافق** قواعده لمشروع SPFx، فعدّلها لكل مشروع تثبّته فيه.
4. **إعداد Sandbox** يُحذف مع مجلده، وهو المتبقي من ملاحظة الشبكة المفعلة.
5. **تحويل نماذج ثلاثية الأبعاد جديدة** لم تعد له أداة في المشروع. تُسترجع من git عند الحاجة.
