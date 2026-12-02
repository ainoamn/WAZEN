# نظام تصميم وازِن — أساس إعادة البناء البصرية

**الحالة:** مرحلة 1 جارية — نظرة عامة + حسابات على `WzCard`/`WzMoney`؛ الشل فوق `fast-shell`.

## مبدأ

- لا Big Bang: الصفحات الحالية تبقى تعمل؛ نبدّل المظهر عبر `.wz-shell` ثم نستبدل المكوّنات صفحة بصفحة.
- هوية وازِن (أخضر `#0d7a65` + IBM Plex Arabic) فوق تخطيط FastBudget، لا Material أزرق دائم.
- كل حساب/جمعية دفتر معزول — لا خلط أرصدة عبر النطاق (انظر `WALLET-ACCOUNTING.md`).

## الملفات

| ملف | دور |
|-----|-----|
| `app/wazen-ds.css` | توكنات `--wz-*` + طبقة `.wz-shell` |
| `components/ui/wz-*.tsx` | Button, Card, Money, Tabs, Empty |
| `components/shell/*` | AppShell, Topbar, FAB, AccountScopeBar |
| `app/wazen-dashboard.tsx` | يركّب الشل؛ الصفحات تنتقل تدريجياً |

## استخدام سريع

```tsx
import { AppShell, ShellTopbar, ShellFab, AccountScopeBar } from "../components/shell";
import { WzButton, WzCard, WzMoney, WzTabs, WzEmpty } from "../components/ui";

<AppShell>
  {/* Sidebar موجود + main */}
</AppShell>

<WzMoney minor={1500} currency="OMR" locale="ar" tone="income" />
```

## طبقات CSS

1. `:root` / `html[data-theme]` — ألوان المنتج العامة  
2. `.app-shell.fast-shell` — تخطيط FB (عرض سايدبار، FAB، …)  
3. `.app-shell.wz-shell` — يعيد تعيين `--fast-header` → وازِن ويضبط الخطوط والظلال  

## المراحل

1. ✅ نظرة عامة / حسابات بـ `WzCard` + `WzMoney` (دفتر معزول — لا مجموع عبر الجمعيات في الموجز)  
2. معاملات + مودال إضافة  
3. باقي الصفحات (أهداف، رسوم، تقويم، …)  
4. إزالة اعتماد Material blue نهائياً عند اكتمال الصفحات  

## لا تفعل

- لا ترفع `public/brand/*-with-bg.png` ولا أسرار.  
- لا تخلط أرصدة الجمعيات في شريط النطاق أو صافي الثروة.  
- لا تعِد شحن ميزات مدمجة (كشف، SSO، واتساب، تسوية رحلة، دمج أعضاء، …).
