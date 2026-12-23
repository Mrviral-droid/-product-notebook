const $ = id => document.getElementById(id);
let db, stream = null, scanLoop = false, currentBarcode = "";
const status = msg => $("status").textContent = msg;
const request = indexedDB.open("ProductNotebookDB", 1);
request.onupgradeneeded = e => {
  const d = e.target.result;
  if (!d.objectStoreNames.contains("products")) d.createObjectStore("products", {keyPath:"barcode"});
};
request.onsuccess = e => { db=e.target.result; renderList(); };
request.onerror = () => status("تعذر فتح قاعدة البيانات في هذا المتصفح.");

function allProducts(){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction("products","readonly"), req=tx.objectStore("products").getAll();
  req.onsuccess=()=>resolve(req.result.sort((a,b)=>a.name.localeCompare(b.name,"ar")));
  req.onerror=()=>reject(req.error);
 });
}
function getProduct(code){
 return new Promise((resolve,reject)=>{
  const req=db.transaction("products","readonly").objectStore("products").get(code);
  req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error);
 });
}
function saveProduct(p){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction("products","readwrite");
  tx.objectStore("products").put(p);
  tx.oncomplete=resolve; tx.onerror=()=>reject(tx.error);
 });
}
function deleteProduct(code){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction("products","readwrite"); tx.objectStore("products").delete(code);
  tx.oncomplete=resolve; tx.onerror=()=>reject(tx.error);
 });
}
function showEditor(code,p){
 currentBarcode=code; $("barcode").value=code;
 $("name").value=p?.name||""; $("price").value=p?.price??"";
 $("quantity").value=p?.quantity??1; $("unit").value=p?.unit||"";
 $("formTitle").textContent=p?"تعديل بيانات المنتج":"حفظ منتج جديد";
 $("found").style.display="none";
 $("editorCard").scrollIntoView({behavior:"smooth",block:"start"});
 $("name").focus();
}
async function lookup(code){
 code=(code||"").trim();
 if(!code){status("أدخل رقم الباركود أولاً.");return;}
 $("barcode").value=code; currentBarcode=code;
 const p=await getProduct(code);
 if(p){
  $("found").style.display="block";
  $("found").innerHTML=`<strong>${escapeHtml(p.name)}</strong><div>السعر: ${escapeHtml(String(p.price))}</div><div>الكمية: ${escapeHtml(String(p.quantity))} ${escapeHtml(p.unit||"")}</div><div class="muted">الباركود: ${escapeHtml(p.barcode)}</div><button class="primary" id="editFound" style="margin-top:10px">تعديل البيانات</button>`;
  $("editFound").onclick=()=>showEditor(code,p);
  $("formTitle").textContent="المنتج موجود";
  status("تم العثور على المنتج المحفوظ.");
 }else{
  $("found").style.display="none";
  showEditor(code,null);
  status("هذا الباركود غير مسجل. أدخل بيانات المنتج ثم احفظه.");
 }
}
function escapeHtml(s){return s.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
async function renderList(){
 if(!db)return;
 const items=await allProducts(); $("count").textContent=items.length;
 if(!items.length){$("list").innerHTML='<p class="muted">لا توجد منتجات محفوظة بعد.</p>';return;}
 $("list").innerHTML=items.map(p=>`<div class="item"><div class="itemtop"><div><div class="itemname">${escapeHtml(p.name)}</div><div class="itemmeta">السعر: ${escapeHtml(String(p.price))} · الكمية: ${escapeHtml(String(p.quantity))} ${escapeHtml(p.unit||"")}</div><div class="itemmeta">الباركود: ${escapeHtml(p.barcode)}</div></div><div style="display:flex;gap:5px;align-items:start"><button data-edit="${escapeHtml(p.barcode)}">تعديل</button><button class="danger" data-del="${escapeHtml(p.barcode)}">حذف</button></div></div></div>`).join("");
 $("list").querySelectorAll("[data-edit]").forEach(b=>b.onclick=async()=>showEditor(b.dataset.edit,await getProduct(b.dataset.edit)));
 $("list").querySelectorAll("[data-del]").forEach(b=>b.onclick=async()=>{if(confirm("هل تريد حذف هذا المنتج؟")){await deleteProduct(b.dataset.del);renderList();status("تم حذف المنتج.");}});
}
$("lookup").onclick=()=>lookup($("barcode").value);
$("barcode").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();lookup($("barcode").value);}});
$("productForm").onsubmit=async e=>{
 e.preventDefault();
 const barcode=$("barcode").value.trim();
 if(!barcode){status("امسح الباركود أو أدخل رقمه قبل الحفظ.");return;}
 const p={barcode,name:$("name").value.trim(),price:Number($("price").value),quantity:Number($("quantity").value),unit:$("unit").value.trim()};
 if(!p.name||!Number.isFinite(p.price)||p.price<0||!Number.isFinite(p.quantity)||p.quantity<=0){status("تحقق من الاسم والسعر والكمية.");return;}
 await saveProduct(p); await renderList(); status("تم حفظ المنتج على هذا الجهاز.");
 $("found").style.display="none"; $("formTitle").textContent="حفظ منتج جديد";
};
$("clearForm").onclick=()=>{ $("productForm").reset(); $("quantity").value=1; currentBarcode=""; $("formTitle").textContent="حفظ منتج جديد"; };
$("startScan").onclick=startCamera;
$("stopScan").onclick=stopCamera;
async function startCamera(){
 if(!("BarcodeDetector" in window)){status("المتصفح لا يدعم قراءة الباركود بالكاميرا. جرّب Chrome المحدّث أو أدخل الرقم يدوياً.");return;}
 try{
  const detector=new BarcodeDetector({formats:["ean_13","ean_8","upc_a","upc_e","code_128","code_39","itf","codabar"]});
  stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}},audio:false});
  $("video").srcObject=stream; $("scanbox").classList.add("active"); scanLoop=true; status("وجّه الكاميرا نحو الباركود وثبّتها قليلاً.");
  const tick=async()=>{
   if(!scanLoop)return;
   try{
    if($("video").readyState>=2){
     const codes=await detector.detect($("video"));
     if(codes.length){const code=codes[0].rawValue; stopCamera(); lookup(code); return;}
    }
   }catch(e){}
   if(scanLoop) requestAnimationFrame(tick);
  }; requestAnimationFrame(tick);
 }catch(e){status("تعذر تشغيل الكاميرا. اسمح للمتصفح باستخدام الكاميرا وافتح التطبيق عبر اتصال آمن (HTTPS).");}
}
function stopCamera(){scanLoop=false;if(stream){stream.getTracks().forEach(t=>t.stop());stream=null;}$("video").srcObject=null;$("scanbox").classList.remove("active");}
$("pickImage").onclick=()=>$("imageFile").click();
$("imageFile").onchange=async e=>{
 const file=e.target.files[0]; if(!file)return;
 if(!("BarcodeDetector" in window)){status("قراءة الصور غير مدعومة في هذا المتصفح.");return;}
 try{
  const detector=new BarcodeDetector({formats:["ean_13","ean_8","upc_a","upc_e","code_128","code_39","itf","codabar"]});
  const bitmap=await createImageBitmap(file), codes=await detector.detect(bitmap);
  if(codes.length)lookup(codes[0].rawValue);else status("لم يتم العثور على باركود واضح في الصورة.");
 }catch(err){status("تعذرت قراءة الصورة.");}
 e.target.value="";
};
if("serviceWorker" in navigator && location.protocol!=="file:"){window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));}
