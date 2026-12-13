package main

import (
	"fmt"
	"html/template"
	"strings"
)

// The two pages this program serves by itself, before the app can run: entering the licence,
// and opening the clinic. They carry no files of their own so they work on a bare computer.
const pageShell = `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Physiolize</title>
<style>
 :root { --navy:#0b3954; --cream:#fffdf7; --line:#e3e0d8; --rose:#b3123f; }
 * { box-sizing: border-box; font-family: "Segoe UI", Tahoma, system-ui, sans-serif; }
 body { margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center;
        background:var(--navy); color:#10242f; padding:24px; }
 .card { background:var(--cream); border-radius:16px; padding:28px; width:100%%; max-width:560px;
         box-shadow:0 18px 50px rgba(0,0,0,.25); }
 h1 { margin:0 0 6px; font-size:24px; color:var(--navy); }
 p { margin:0 0 18px; line-height:1.7; color:#44535c; }
 label { display:block; font-size:14px; font-weight:600; margin:14px 0 6px; }
 input { width:100%%; padding:11px 12px; border:1px solid var(--line); border-radius:10px; font-size:16px; background:#fff; }
 input:focus { outline:2px solid var(--navy); outline-offset:1px; }
 .row { display:flex; gap:12px; flex-wrap:wrap; }
 .row > div { flex:1 1 200px; }
 button { margin-top:20px; width:100%%; padding:12px; border:0; border-radius:10px; background:var(--navy);
          color:#fff; font-size:16px; font-weight:600; cursor:pointer; }
 button:disabled { opacity:.6; cursor:default; }
 .fp { font-family: Consolas, monospace; font-size:22px; letter-spacing:3px; background:#fff; border:1px dashed var(--line);
       border-radius:10px; padding:12px; text-align:center; direction:ltr; }
 .msg { margin-top:14px; padding:10px 12px; border-radius:10px; display:none; }
 .bad { background:#fdeaea; color:#8f1d1d; display:block; }
 .ok { background:#e8f5ee; color:#145c36; display:block; }
 .ltr { direction:ltr; text-align:left; }
 small { color:#67757d; }
</style></head><body><div class="card">%s</div></body></html>`

func licencePage(reason string) string {
	body := fmt.Sprintf(`
<h1>تفعيل Physiolize على هذا الجهاز</h1>
<p>أرسل الرقم التالي إلى Physiolize، وستحصل على مفتاح التفعيل الخاص بهذا الجهاز.</p>
<div class="fp" id="fp">%s</div>
<button type="button" onclick="navigator.clipboard.writeText('%s');this.textContent='تم النسخ'">انسخ رقم الجهاز</button>
<label for="key">مفتاح التفعيل</label>
<input id="key" class="ltr" autocomplete="off" placeholder="الصق المفتاح هنا">
<button id="go" type="button">تفعيل</button>
<div class="msg" id="msg"></div>
<p style="margin-top:18px"><small>%s</small></p>
<script>
 const msg = document.getElementById('msg'), go = document.getElementById('go');
 go.onclick = async () => {
   const key = document.getElementById('key').value.trim();
   if (!key) return;
   go.disabled = true;
   const r = await fetch('/local/v1/licence', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ key }) });
   const d = await r.json().catch(() => ({}));
   if (r.ok) { msg.className='msg ok'; msg.textContent='تم التفعيل. جارٍ فتح النظام…'; setTimeout(()=>location.href='/', 1200); }
   else { msg.className='msg bad'; msg.textContent = d.message || 'المفتاح غير صحيح'; go.disabled = false; }
 };
</script>`, template.HTMLEscapeString(Fingerprint()), template.JSEscapeString(Fingerprint()), template.HTMLEscapeString(reasonText(reason)))
	return fmt.Sprintf(pageShell, body)
}

func reasonText(reason string) string {
	switch {
	case reason == "" || strings.Contains(reason, "no licence"):
		return "هذا الجهاز لم يُفعّل بعد."
	case strings.Contains(reason, "another computer"):
		return "هذا المفتاح يخص جهازًا آخر. أرسل رقم الجهاز أعلاه للحصول على مفتاح جديد."
	case strings.Contains(reason, "not issued"):
		return "هذا المفتاح غير صادر من Physiolize."
	case strings.Contains(reason, "ended on"):
		return "انتهت مدة هذا المفتاح. تواصل مع Physiolize."
	default:
		return "المفتاح غير صالح."
	}
}

func setupPage() string {
	body := `
<h1>تجهيز العيادة</h1>
<p>هذه الخطوة تتم مرة واحدة على هذا الجهاز. البيانات كلها تُحفظ هنا داخل العيادة.</p>
<div class="row">
 <div><label for="car">اسم العيادة بالعربية</label><input id="car"></div>
 <div><label for="cen">اسم العيادة بالإنجليزية</label><input id="cen" class="ltr"></div>
</div>
<div class="row">
 <div><label for="nar">اسمك بالعربية</label><input id="nar"></div>
 <div><label for="nen">اسمك بالإنجليزية</label><input id="nen" class="ltr"></div>
</div>
<div class="row">
 <div><label for="phone">رقم العيادة</label><input id="phone" class="ltr" inputmode="tel"></div>
 <div><label for="email">بريدك الإلكتروني (للدخول)</label><input id="email" class="ltr" autocomplete="username"></div>
</div>
<label for="pw">كلمة المرور</label>
<input id="pw" type="password" class="ltr" autocomplete="new-password">
<small>10 أحرف على الأقل. اكتبها في مكان آمن: لا يوجد بريد لاسترجاعها.</small>
<button id="go" type="button">إنشاء العيادة</button>
<div class="msg" id="msg"></div>
<script>
 const v = id => document.getElementById(id).value.trim();
 const msg = document.getElementById('msg'), go = document.getElementById('go');
 go.onclick = async () => {
   go.disabled = true;
   const r = await fetch('/local/v1/setup', { method:'POST', headers:{'Content-Type':'application/json'},
     body: JSON.stringify({ ClinicAr: v('car'), ClinicEn: v('cen'), NameAr: v('nar'), NameEn: v('nen'),
       Phone: v('phone'), Email: v('email'), Password: document.getElementById('pw').value }) });
   const d = await r.json().catch(() => ({}));
   if (r.ok) { msg.className='msg ok'; msg.textContent='تم إنشاء العيادة. جارٍ فتح النظام…'; setTimeout(()=>location.href='/', 1200); }
   else { msg.className='msg bad'; msg.textContent = d.message || 'تعذّر إنشاء العيادة'; go.disabled = false; }
 };
</script>`
	return fmt.Sprintf(pageShell, body)
}
