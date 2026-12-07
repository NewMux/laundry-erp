-- The filming shop's own data in Arabic, for the Arabic sales demo: staff, customers, packages, expense
-- categories and suppliers, written the way an Arabic-speaking owner would enter them. Expat staff and
-- customers, the hotel and the clinic keep their English names, as they would in a Bahraini shop.
--
-- Run after seed-video-shop.ts, against the filming database only (never a real shop's):
--   psql postgresql://laundry:laundry@localhost:5432/laundry_video -f scripts/arabize-video-shop.sql
\set ON_ERROR_STOP on
begin;
create temp table shop on commit drop as select id from "Tenant" where slug = 'demo';

update "User" x set name = v.ar from (values
  ('Jassim (Owner)', 'جاسم'), ('Fatima (Manager)', 'فاطمة'), ('Ravi (Cashier)', 'Ravi'), ('Anil (Worker)', 'Anil')
) v(en, ar) where x.name = v.en and x."tenantId" in (select id from shop);

update "Employee" x set position = v.position, nationality = v.nationality from (values
  ('Fatima', 'مديرة المحل', 'بحرينية'), ('Ravi', 'كاشير', 'هندي'), ('Anil', 'غسّال وكوّاء', 'هندي')
) v(name, position, nationality) where x.name = v.name and x."tenantId" in (select id from shop);

update "PayrollItem" x set position = v.position from (values
  ('Shop manager', 'مديرة المحل'), ('Counter cashier', 'كاشير'), ('Washer / presser', 'غسّال وكوّاء')
) v(en, position) where x.position = v.en and x."tenantId" in (select id from shop);

update "Customer" x set name = v.ar from (values
  ('Abdulrahman Bucheeri', 'عبدالرحمن بوشهري'), ('Ahmed Al-Khalifa', 'أحمد المناعي'), ('Ali Abdulla', 'علي عبدالله'),
  ('Amina Yusuf', 'أمينة يوسف'), ('Dana Al-Sulaiti', 'دانة السليطي'), ('Fatima Al-Mahmood', 'فاطمة المحمود'),
  ('Hamad Al-Rumaihi', 'حمد الرميحي'), ('Huda Al-Qassab', 'هدى القصاب'), ('Hussain Ebrahim', 'حسين إبراهيم'),
  ('Jassim Al-Shirawi', 'جاسم الشيراوي'), ('Khalid Al-Doseri', 'خالد الدوسري'), ('Layla Mansoor', 'ليلى منصور'),
  ('Mahmood Taqi', 'محمود تقي'), ('Mariam Hassan', 'مريم حسن'), ('Mohamed Al-Sayed', 'محمد السيد'),
  ('Noora Al-Ansari', 'نورة الأنصاري'), ('Omar Farooq', 'عمر فاروق'), ('Rashid Al-Binali', 'راشد البنعلي'),
  ('Reem Al-Kooheji', 'ريم الكوهجي'), ('Salman Al-Musallam', 'سلمان المسلّم'), ('Sara Al-Zayani', 'سارة الزياني'),
  ('Yousif Jaffar', 'يوسف جعفر'), ('Zainab Al-Aali', 'زينب العالي')
) v(en, ar) where x.name = v.en and x."tenantId" in (select id from shop);

update "Package" x set name = v.ar from (values
  ('Pay BHD 20, get BHD 25', 'ادفع 20 د.ب واحصل على 25'), ('Pay BHD 50, get BHD 65', 'ادفع 50 د.ب واحصل على 65'),
  ('30 Thobes Wash & Iron', '30 ثوب غسيل وكي')
) v(en, ar) where x.name = v.en and x."tenantId" in (select id from shop);
update "CustomerPackage" x set name = p.name from "Package" p where x."packageId" = p.id and x."tenantId" in (select id from shop);

update "ExpenseCategory" x set name = v.ar from (values
  ('Rent', 'الإيجار'), ('Electricity & Water', 'الكهرباء والماء'), ('Detergents & Supplies', 'المنظفات والمستلزمات'),
  ('Salaries', 'الرواتب'), ('Maintenance', 'الصيانة'), ('Marketing', 'التسويق'), ('Government Fees', 'الرسوم الحكومية'),
  ('Other', 'أخرى')
) v(en, ar) where x.name = v.en and x."tenantId" in (select id from shop);

update "Expense" x set vendor = v.ar from (values
  ('Al Jazira Supplies', 'مؤسسة الجزيرة للمستلزمات'), ('EWA', 'هيئة الكهرباء والماء'), ('Landlord', 'مالك العقار')
) v(en, ar) where x.vendor = v.en and x."tenantId" in (select id from shop);
update "RecurringExpense" x set vendor = v.ar from (values
  ('Al Jazira Supplies', 'مؤسسة الجزيرة للمستلزمات'), ('EWA', 'هيئة الكهرباء والماء'), ('Landlord', 'مالك العقار')
) v(en, ar) where x.vendor = v.en and x."tenantId" in (select id from shop);

commit;
