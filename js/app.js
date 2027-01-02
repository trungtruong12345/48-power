
(function(){
  "use strict";



  var state = { chapters: [], current: null, fontStep: 0 };
  var mainView = "boot";

  /* ---------- storage helpers ---------- */
  function lsGet(k, fallback){ try{ var v = localStorage.getItem(k); return v===null? fallback : v; }catch(e){ return fallback; } }
  function lsSet(k, v){ try{ localStorage.setItem(k, v); }catch(e){} }

  /* ---------- Vietnamese-aware fold for search ---------- */
  function foldVN(s){
    return s.normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/đ/g,"d").replace(/Đ/g,"D").toLowerCase();
  }
  function foldedContent(c){
    if(c.foldedBlob === null) c.foldedBlob = foldVN(c.title + " " + c.content);
    return c.foldedBlob;
  }

  /* ---------- shared inline helpers ---------- */
  function escapeHtml(s){
    return s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
  }
  function inline(s){
    s = escapeHtml(s);
    s = s.replace(/__(.+?)__/g, '<strong class="selected-bold">$1</strong>');
    s = s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/(^|[^*])\*([^*]+?)\*(?!\*)/g, "$1<em>$2</em>");
    return s;
  }

  /* ---------- extract fully-uppercase bold clauses ("câu chốt") ---------- */
  function isAllCapsVN(s){
    var letters = s.replace(/[^A-Za-zÀ-ỹĐđ]/g, "");
    if(!letters) return false;
    return letters === letters.toUpperCase() && letters !== letters.toLowerCase();
  }
  function extractKeyLines(content){
    var found = content.match(/\*\*([^*]+)\*\*/g) || [];
    var seen = {}, out = [];
    found.forEach(function(m){
      var text = m.slice(2, -2).trim();
      if(!text || seen[text] || !isAllCapsVN(text)) return;
      seen[text] = true;
      out.push(text);
    });
    return out;
  }
  function joinParagraphLines(lines){
    var out = inline(lines[0]);
    for(var k=1;k<lines.length;k++){
      out += (lines[k].indexOf("**")===0 ? "<br>" : " ") + inline(lines[k]);
    }
    return out;
  }

  /* =================================================================
     renderMD — ORIGINAL renderer, used ONLY for chapter 0 ("Lời nói
     đầu"), which was never part of the narrative-prose rewrite and
     still uses the old "**N.** ..." numbered-point summary format.
     ================================================================= */
  var POINT_RE = /^\*\*(\d+)\.\s*([^*]*)\*\*/;
  var NOTE_LABEL_RE = /^\*\*(Hình ảnh|Ý kiến chuyên gia|Diễn giải|Ví dụ)/;
  function renderMD(md){
    var blocks = md.replace(/\r\n/g,"\n").split(/\n\s*\n/).map(function(b){return b.trim();}).filter(Boolean);
    var html = "";
    for(var bi=0; bi<blocks.length; bi++){
      var lines = blocks[bi].split("\n").map(function(l){return l.trim();}).filter(Boolean);
      if(lines[0].indexOf("### ") === 0){
        html += "<h3>" + inline(lines[0].slice(4)) + "</h3>";
        continue;
      }
      if(lines[0].indexOf("## ") === 0){
        html += "<h2>" + inline(lines[0].slice(3)) + "</h2>";
        continue;
      }
      if(/^-{3,}$/.test(lines[0]) && lines.length===1){
        html += "<hr>";
        continue;
      }
      if(lines.length===2 && /^\*\*Thực tế:\*\*/i.test(lines[0]) && /^\*\*Mơ tưởng:\*\*/i.test(lines[1])){
        var realText = inline(lines[0].replace(/^\*\*Thực tế:\*\*\s*/i, ""));
        var dreamText = inline(lines[1].replace(/^\*\*Mơ tưởng:\*\*\s*/i, ""));
        html += '<div class="contrast">'
              + '<div class="contrast-row"><span class="contrast-tag real">Thực tế</span><p>' + realText + '</p></div>'
              + '<div class="contrast-row"><span class="contrast-tag dream">Mơ tưởng</span><p>' + dreamText + '</p></div>'
              + '</div>';
        continue;
      }
      if(lines.length===1 && /:\*{0,2}$/.test(lines[0]) && bi+1 < blocks.length){
        var nextLines = blocks[bi+1].split("\n").map(function(l){return l.trim();}).filter(Boolean);
        var nextIsSeparateItem = nextLines[0].indexOf("## ")===0
          || nextLines[0].indexOf("### ")===0
          || (/^-{3,}$/.test(nextLines[0]) && nextLines.length===1)
          || POINT_RE.test(nextLines[0])
          || NOTE_LABEL_RE.test(nextLines[0]);
        if(!nextIsSeparateItem){
          lines = lines.concat(nextLines);
          bi++;
        }
      }
      var trailingHr = lines.length > 1 && /^-{3,}$/.test(lines[lines.length-1]);
      if(trailingHr) lines = lines.slice(0,-1);

      var pointMatch = lines[0].match(POINT_RE);
      var bodyLines = lines;
      if(pointMatch){
        var rest = lines[0].slice(pointMatch[0].length).trim();
        var leadIn = pointMatch[2].trim() ? ("**" + pointMatch[2].trim() + "** ") : "";
        bodyLines = [leadIn + rest].concat(lines.slice(1));
      }

      var bulletStart = -1;
      for(var i=bodyLines.length-1;i>=0;i--){ if(bodyLines[i].indexOf("- ")===0) bulletStart=i; else break; }
      var quoteStart = -1;
      for(var j=bodyLines.length-1;j>=0;j--){ if(bodyLines[j].indexOf("> ")===0 || bodyLines[j]===">") quoteStart=j; else break; }

      var bodyInner = "";
      if(bulletStart !== -1){
        if(bulletStart > 0) bodyInner += "<p>" + joinParagraphLines(bodyLines.slice(0,bulletStart)) + "</p>";
        bodyInner += "<ul>" + bodyLines.slice(bulletStart).map(function(l){return "<li>"+inline(l.slice(2))+"</li>";}).join("") + "</ul>";
      } else if(quoteStart !== -1){
        if(quoteStart > 0) bodyInner += "<p>" + joinParagraphLines(bodyLines.slice(0,quoteStart)) + "</p>";
        var qlines = bodyLines.slice(quoteStart).map(function(l){ return l.replace(/^>\s?/, ""); }).filter(Boolean);
        bodyInner += "<blockquote>" + qlines.map(function(l){return "<p>"+inline(l)+"</p>";}).join("") + "</blockquote>";
      } else {
        bodyInner = "<p>" + joinParagraphLines(bodyLines) + "</p>";
      }

      var fragment = pointMatch
        ? ('<div class="point"><span class="point-num">' + pointMatch[1] + '</span><div class="point-body">' + bodyInner + '</div></div>')
        : bodyInner;

      html += NOTE_LABEL_RE.test(lines[0]) ? ('<div class="note">' + fragment + '</div>') : fragment;
      if(trailingHr) html += "<hr>";
    }
    return html;
  }

  /* =================================================================
     renderPrinciple — NEW renderer for the 48 rewritten narrative-prose
     principle files (plain-prose VI PHẠM/TUÂN THỦ/CỐT TỦY/NGHỊCH ĐẢO
     structure, no bold markup for section labels). Reuses the same
     visual vocabulary (h2/h3/.note/.point/blockquote) as renderMD so
     the page looks like one consistent house style.

     Grammar handled (see build plan for the source survey this is
     based on):
       - a lone "---" line               -> <hr>
       - a lone "PHẦN <roman>: ..." line  -> <h3> (Phần I/II sub-divider)
       - a lone ALL-CAPS line (any text, not just a fixed list of
         section names — chapter 24 uses its own bespoke headers)
                                           -> <h2> section header
       - a lone "Hình ảnh:" / "Ý kiến chuyên gia:" label line (and its
         "(Phần I)"/"ghi nhớ"/"cần ghi nhớ" variants) -> opens a .note
         card that swallows every following block until the next
         header/label/hr/Phần boundary
       - any block whose LAST line is a standalone "(Tên, năm...)"
         attribution -> <blockquote> (quote lines + muted attribution,
         same look as the old renderer's blockquote)
       - a block starting with a plain "N. " (chapter 24's "quy luật
         triều chính" list, not bold-marked like the old "**N.**")
                                           -> .point badge+body
       - everything else                  -> plain <p>
     ================================================================= */
  var PHAN_RE = /^PHẦN\s+[IVXLCDM]+\s*:/;
  var LABEL_RE = /^(Hình ảnh|Ý kiến chuyên gia)(\s+(ghi nhớ|cần ghi nhớ))?(\s*\(Phần\s+[IVXLCDM]+\))?:$/;
  var ATTRIB_RE = /^\([^()]{2,90}\)$/;
  var NUM_POINT_RE = /^(\d+)\.\s+(.*)$/;

  function isBoundaryLine(line){
    return LABEL_RE.test(line) || PHAN_RE.test(line) || /^-{3,}$/.test(line) || isAllCapsVN(line);
  }

  function renderBodyBlock(lines){
    if(lines.length>1 && ATTRIB_RE.test(lines[lines.length-1])){
      var quoteLines = lines.slice(0,-1);
      var attrib = lines[lines.length-1];
      var qp = quoteLines.map(function(l){return "<p>"+inline(l)+"</p>";}).join("");
      return "<blockquote>" + qp + "<p>" + inline(attrib) + "</p></blockquote>";
    }
    var firstBullet = lines.findIndex(function(l){ return l.indexOf("- ")===0; });
    if(firstBullet === 0){
      var bulletLines = lines.filter(function(l){ return l.indexOf("- ")===0; });
      return "<ul>" + bulletLines.map(function(l){
        return "<li>"+inline(l.slice(2))+"</li>";
      }).join("") + "</ul>";
    }
    if(firstBullet > 0){
      var leadLines = lines.slice(0, firstBullet);
      var remainingBulletLines = lines.slice(firstBullet).filter(function(l){ return l.indexOf("- ")===0; });
      var mixedHtml = "<p>" + joinParagraphLines(leadLines) + "</p>";
      mixedHtml += "<ul>" + remainingBulletLines.map(function(l){
        return "<li>"+inline(l.slice(2))+"</li>";
      }).join("") + "</ul>";
      return mixedHtml;
    }
    var m = lines[0].match(NUM_POINT_RE);
    if(m){
      var num = m[1];
      var restLines = [m[2]].concat(lines.slice(1));
      return '<div class="point"><span class="point-num">'+num+'</span><div class="point-body"><p>'+joinParagraphLines(restLines)+'</p></div></div>';
    }
    return "<p>" + joinParagraphLines(lines) + "</p>";
  }

  function renderPrinciple(md){
    var blocks = md.replace(/\r\n/g,"\n").split(/\n\s*\n/).map(function(b){return b.trim();}).filter(Boolean);
    var html = "";
    var i = 0;
    while(i < blocks.length){
      var lines = blocks[i].split("\n").map(function(l){return l.trim();}).filter(Boolean);

      if(lines.length===1 && /^-{3,}$/.test(lines[0])){
        html += "<hr>"; i++; continue;
      }
      if(lines.length===1 && PHAN_RE.test(lines[0])){
        html += "<h3>" + inline(lines[0]) + "</h3>"; i++; continue;
      }
      if(LABEL_RE.test(lines[0])){
        // Nhan "Hinh anh:"/"Y kien chuyen gia:" trong file nguon dinh LIEN
        // (khong co dong trong) voi dong noi dung dau tien ngay sau no, nen
        // label + phan con lai cua CHINH block nay phai duoc tach rieng,
        // khong the doi hoi ca block chi co 1 dong.
        var label = lines[0].slice(0, -1);
        var inner = '<p style="margin:0 0 .5em;text-indent:0"><strong>' + inline(label) + ':</strong></p>';
        var restOfFirstBlock = lines.slice(1);
        if(restOfFirstBlock.length) inner += renderBodyBlock(restOfFirstBlock);
        var j = i+1;
        while(j < blocks.length){
          var peekLines = blocks[j].split("\n").map(function(l){return l.trim();}).filter(Boolean);
          if(isBoundaryLine(peekLines[0])) break;
          inner += renderBodyBlock(peekLines);
          j++;
        }
        html += '<div class="note">' + inner + '</div>';
        i = j; continue;
      }
      if(lines.length===1 && isAllCapsVN(lines[0])){
        html += "<h2>" + inline(lines[0]) + "</h2>"; i++; continue;
      }
      html += renderBodyBlock(lines);
      i++;
    }
    return html;
  }

  function renderChapter05(md){
    return renderMD(md)
      .replace(/<p>Hình ảnh:\s*([\s\S]*?)<\/p>(?:<hr>(?=<h2>))?/, '<div class="note"><p style="margin:0 0 .5em;text-indent:0"><strong>Hình ảnh:</strong></p><p>$1</p></div>')
      .replace(/<p>TÓM LẠI<\/p>(<ul>[\s\S]*?<\/ul>)/, '<div class="tomlai"><span class="tomlai-label">Tóm lại</span>$1</div>');
  }

  /* ---------- theme ---------- */
  function applyTheme(t){
    var actual = (t==="light" || t==="dark" || t==="icon") ? t : "icon";
    document.documentElement.setAttribute("data-theme", actual);
    var names = {dark:"tối", light:"sáng", icon:"biểu tượng xanh"};
    var nextNames = {dark:"sáng", light:"biểu tượng xanh", icon:"tối"};
    var themeButton = document.getElementById("themeBtn");
    var label = "Giao diện " + names[actual] + ". Nhấn để chuyển sang " + nextNames[actual];
    themeButton.setAttribute("aria-label", label);
    themeButton.title = label;
    document.querySelectorAll("#main img[data-image][src]").forEach(function(img){ setImageSource(img, true); });
  }
  var savedTheme = lsGet("theme", null);
  applyTheme(savedTheme);
  document.getElementById("themeBtn").addEventListener("click", function(){
    var cur = document.documentElement.getAttribute("data-theme");
    var effective = cur || "icon";
    var next = {dark:"light", light:"icon", icon:"dark"}[effective] || "dark";
    applyTheme(next);
    lsSet("theme", next);
  });

  /* ---------- font size (saved separately for mobile vs desktop widths) ---------- */
  function fontStepKey(){
    return (window.matchMedia && window.matchMedia("(max-width:860px)").matches) ? "fontStep_mobile" : "fontStep_desktop";
  }
  state.fontStep = parseInt(lsGet(fontStepKey(),"0"),10) || 0;
  function applyFontScale(){
    var scale = Math.max(0.85, Math.min(1.35, 1 + state.fontStep*0.08));
    document.documentElement.style.setProperty("--reading-scale", scale);
  }
  applyFontScale();

  /* ---------- tên lối tắt (ghi đè giá trị trong nội dung mã hóa) ---------- */
  document.title = "48 Laws";
  var appTitleMeta = document.querySelector('meta[name="apple-mobile-web-app-title"]');
  if(appTitleMeta) appTitleMeta.content = "48 Laws";

  /* ---------- mobile drawer ---------- */
  var sidebar = document.getElementById("sidebar");
  var scrim = document.getElementById("scrim");
  var sidebarList = document.getElementById("sidebarList");
  // Nút trong nội dung mã hóa được dựng lại thành một mục thường, đặt đầu danh sách để cuộn cùng.
  var truthsTitle = "Những sự thật về quyền lực và quan hệ";
  var truthsNav = document.getElementById("truthsNavBtn");
  truthsNav.className = "side-item";
  truthsNav.innerHTML = '<span class="side-num">88</span><span><span class="side-title">' + truthsTitle + '</span></span>';
  var mainEl = document.getElementById("main");
  var homeScrollKey = "scroll_home_main_v1";
  var truthsScrollKey = "scroll_truths_main_v1";
  var sidebarScrollKey = "scroll_sidebar_list_v1";
  var scrollRetention = 25 * 24 * 60 * 60 * 1000;
  var mainScrollSaveTimer = 0;
  var sidebarScrollSaveTimer = 0;

  function saveScrollPosition(key, element){
    lsSet(key, JSON.stringify({top:element.scrollTop, updatedAt:Date.now()}));
  }

  function readScrollPosition(key){
    var saved = lsGet(key, null);
    if(!saved) return null;
    var position;
    try {
      position = JSON.parse(saved);
    } catch(error) {
      lsSet(key, "");
      return null;
    }
    var now = Date.now();
    if(!position || !Number.isFinite(position.top) || position.top < 0
      || !Number.isSafeInteger(position.updatedAt) || position.updatedAt > now
      || now - position.updatedAt >= scrollRetention){
      lsSet(key, "");
      return null;
    }
    return position;
  }

  function restoreScrollPosition(key, element){
    var position = readScrollPosition(key);
    if(!position){
      element.scrollTop = 0;
      return;
    }
    element.scrollTop = position.top;
    position.updatedAt = Date.now();
    lsSet(key, JSON.stringify(position));
  }

  function saveMainScrollPosition(){
    if(mainView === "home") saveScrollPosition(homeScrollKey, mainEl);
    else if(mainView === "truths"){
      var search = document.getElementById("truthsSearch");
      if(!search) return;
      var expanded = Array.from(mainEl.querySelectorAll('.truth-rel-toggle[aria-expanded="true"]')).map(function(button){
        return button.getAttribute("aria-controls");
      });
      var mainTop = mainEl.getBoundingClientRect().top;
      var anchor = Array.from(mainEl.querySelectorAll(".truth-entry")).find(function(entry){
        return !entry.hidden && entry.getBoundingClientRect().bottom > mainTop;
      });
      var position = {top:mainEl.scrollTop, updatedAt:Date.now(), query:search.value, expanded:expanded};
      if(anchor){
        position.anchor = anchor.querySelector(".truth-rel-toggle").getAttribute("aria-controls");
        position.offset = anchor.getBoundingClientRect().top - mainTop;
      }
      lsSet(truthsScrollKey, JSON.stringify(position));
    }
  }

  var pendingTruthAnchor = null;
  function applyTruthAnchor(position){
    if(mainView !== "truths" || !position || typeof position.anchor !== "string"
      || !Number.isFinite(position.offset)) return;
    var panel = document.getElementById(position.anchor);
    var entry = panel && panel.closest(".truth-entry");
    if(!entry || entry.hidden) return;
    mainEl.scrollTop += entry.getBoundingClientRect().top - mainEl.getBoundingClientRect().top - position.offset;
  }
  if(document.fonts && document.fonts.addEventListener){
    document.fonts.addEventListener("loadingdone", function(){
      requestAnimationFrame(function(){
        if(!pendingTruthAnchor || mainView !== "truths") return;
        applyTruthAnchor(pendingTruthAnchor);
        saveMainScrollPosition();
      });
    });
  }

  function scheduleMainScrollSave(){
    if(mainView !== "home" && mainView !== "truths") return;
    clearTimeout(mainScrollSaveTimer);
    mainScrollSaveTimer = setTimeout(function(){
      mainScrollSaveTimer = 0;
      saveMainScrollPosition();
    }, 120);
  }

  function scheduleSidebarScrollSave(){
    clearTimeout(sidebarScrollSaveTimer);
    sidebarScrollSaveTimer = setTimeout(function(){
      sidebarScrollSaveTimer = 0;
      saveScrollPosition(sidebarScrollKey, sidebarList);
    }, 120);
  }

  function flushScrollPositions(){
    clearTimeout(mainScrollSaveTimer);
    clearTimeout(sidebarScrollSaveTimer);
    mainScrollSaveTimer = 0;
    sidebarScrollSaveTimer = 0;
    saveMainScrollPosition();
    saveScrollPosition(sidebarScrollKey, sidebarList);
  }

  mainEl.addEventListener("scroll", scheduleMainScrollSave, {passive:true});
  ["wheel", "touchstart", "pointerdown", "keydown"].forEach(function(type){
    mainEl.addEventListener(type, function(){ pendingTruthAnchor = null; }, {passive:true});
  });
  sidebarList.addEventListener("scroll", scheduleSidebarScrollSave, {passive:true});
  window.addEventListener("pagehide", flushScrollPositions);

  function openDrawer(){ void sidebar.offsetHeight; sidebar.classList.add("open"); scrim.classList.add("show"); }
  function closeDrawer(){
    sidebar.classList.remove("open"); scrim.classList.remove("show");
    if(drawerQuery.matches && sidebar.contains(document.activeElement)) document.activeElement.blur();
  }
  scrim.addEventListener("click", closeDrawer);

  /* ---------- vuốt ngang để mở/đóng sidebar trên mobile ---------- */
  var drawerQuery = window.matchMedia("(max-width:860px)");
  var swipeEdge = 30; // chừa mép màn hình cho thao tác Back của hệ điều hành/trình duyệt
  var swipeDistance = 48;
  var swipeRequested = false;

  function initDrawerSwipe(TinyGesture){
    var gesture = new TinyGesture(document.body, {mouseSupport:false});
    var tracking = false;
    // TinyGesture không nghe touchcancel; thiếu dòng này, cú vuốt sau khi bị hệ thống cắt ngang sẽ bị mất.
    document.body.addEventListener("touchcancel", gesture._onTouchEnd, {passive:true});
    gesture.on("panstart", function(event){
      var x = event.changedTouches[0].clientX;
      tracking = drawerQuery.matches && event.touches.length === 1
        && x > swipeEdge && x < window.innerWidth - swipeEdge
        && !document.documentElement.classList.contains("zoomed")
        && !document.querySelector("dialog[open],.lightbox")
        && !event.target.closest("input,textarea,select,[contenteditable]")
        && String(window.getSelection()) === "";
    });
    gesture.on("panmove", function(event){
      if(!tracking) return;
      var dx = gesture.touchMoveX, dy = gesture.touchMoveY;
      if(event.touches.length > 1 || (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx))){
        tracking = false;
      } else if(Math.abs(dx) >= swipeDistance && Math.abs(dx) > 1.5 * Math.abs(dy)){
        tracking = false;
        if(dx > 0) openDrawer(); else closeDrawer();
      }
    });
  }

  function loadDrawerSwipe(){
    if(swipeRequested || !drawerQuery.matches) return;
    swipeRequested = true;
    var script = document.createElement("script");
    script.src = "js/tinygesture.js";
    script.onload = function(){ initDrawerSwipe(window.TinyGesture); };
    script.onerror = function(){ swipeRequested = false; script.remove(); };
    document.head.appendChild(script);
  }
  drawerQuery.addEventListener("change", loadDrawerSwipe);
  loadDrawerSwipe();

  // Khi đang phóng to, trả lại thao tác kéo ngang cho trình duyệt.
  if(window.visualViewport){
    window.visualViewport.addEventListener("resize", function(){
      document.documentElement.classList.toggle("zoomed", window.visualViewport.scale > 1.01);
    });
  }

  document.getElementById("brandBtn").addEventListener("click", function(){ closeDrawer(); navigate(""); });

  /* ---------- desktop sidebar collapse (persisted) ---------- */
  var layoutEl = document.querySelector(".layout");
  var isDesktopWidth = window.matchMedia && window.matchMedia("(min-width:861px)").matches;
  if(isDesktopWidth && lsGet("sidebarCollapsed","0") === "1") layoutEl.classList.add("collapsed");
  document.getElementById("sidebarToggleBtn").addEventListener("click", function(){
    var collapsed = layoutEl.classList.toggle("collapsed");
    lsSet("sidebarCollapsed", collapsed ? "1" : "0");
  });

  /* ---------- load external images only near the viewport ---------- */
  var imageObserver = null;
  var originalImagePaths = {"img-0":"images/original/img-0.webp","thumb-0":"images/original/thumb-0.webp","img-1":"images/original/img-1.webp","thumb-1":"images/original/thumb-1.webp","img-2":"images/original/img-2.webp","thumb-2":"images/original/thumb-2.webp","img-3":"images/original/img-3.webp","thumb-3":"images/original/thumb-3.webp","img-4":"images/original/img-4.webp","thumb-4":"images/original/thumb-4.webp","img-5":"images/original/img-5.jpg","thumb-5":"images/original/thumb-5.webp","img-6":"images/original/img-6.webp","thumb-6":"images/original/thumb-6.webp","img-7":"images/original/img-7.webp","thumb-7":"images/original/thumb-7.webp","img-8":"images/original/img-8.webp","thumb-8":"images/original/thumb-8.webp","img-9":"images/original/img-9.jpg","thumb-9":"images/original/thumb-9.webp","img-10":"images/original/img-10.jpg","thumb-10":"images/original/thumb-10.jpg","img-11":"images/original/img-11.webp","thumb-11":"images/original/thumb-11.webp","img-12":"images/original/img-12.webp","thumb-12":"images/original/thumb-12.webp","img-13":"images/original/img-13.webp","thumb-13":"images/original/thumb-13.webp","img-14":"images/original/img-14.jpg","thumb-14":"images/original/thumb-14.jpg","img-15":"images/original/img-15.webp","thumb-15":"images/original/thumb-15.webp","img-16":"images/original/img-16.webp","thumb-16":"images/original/thumb-16.webp","img-17":"images/original/img-17.jpg","thumb-17":"images/original/thumb-17.webp","img-18":"images/original/img-18.webp","thumb-18":"images/original/thumb-18.webp","img-19":"images/original/img-19.jpg","thumb-19":"images/original/thumb-19.jpg","img-20":"images/original/img-20.webp","thumb-20":"images/original/thumb-20.webp","img-21":"images/original/img-21.webp","thumb-21":"images/original/thumb-21.webp","img-22":"images/original/img-22.webp","thumb-22":"images/original/thumb-22.webp","img-23":"images/original/img-23.jpg","thumb-23":"images/original/thumb-23.webp","img-24":"images/original/img-24.webp","thumb-24":"images/original/thumb-24.webp","img-25":"images/original/img-25.webp","thumb-25":"images/original/thumb-25.webp","img-26":"images/original/img-26.webp","thumb-26":"images/original/thumb-26.webp","img-27":"images/original/img-27.webp","thumb-27":"images/original/thumb-27.webp","img-28":"images/original/img-28.webp","thumb-28":"images/original/thumb-28.webp","img-29":"images/original/img-29.webp","thumb-29":"images/original/thumb-29.webp","img-30":"images/original/img-30.webp","thumb-30":"images/original/thumb-30.webp","img-31":"images/original/img-31.webp","thumb-31":"images/original/thumb-31.webp","img-32":"images/original/img-32.webp","thumb-32":"images/original/thumb-32.webp","img-33":"images/original/img-33.webp","thumb-33":"images/original/thumb-33.webp","img-34":"images/original/img-34.webp","thumb-34":"images/original/thumb-34.webp","img-35":"images/original/img-35.webp","thumb-35":"images/original/thumb-35.webp","img-36":"images/original/img-36.jpg","thumb-36":"images/original/thumb-36.webp","img-37":"images/original/img-37.webp","thumb-37":"images/original/thumb-37.webp","img-38":"images/original/img-38.webp","thumb-38":"images/original/thumb-38.webp","img-39":"images/original/img-39.webp","thumb-39":"images/original/thumb-39.webp","img-40":"images/original/img-40.webp","thumb-40":"images/original/thumb-40.webp","img-41":"images/original/img-41.webp","thumb-41":"images/original/thumb-41.webp","img-42":"images/original/img-42.webp","thumb-42":"images/original/thumb-42.webp","img-43":"images/original/img-43.webp","thumb-43":"images/original/thumb-43.webp","img-44":"images/original/img-44.jpg","thumb-44":"images/original/thumb-44.jpg","img-45":"images/original/img-45.webp","thumb-45":"images/original/thumb-45.webp","img-46":"images/original/img-46.jpg","thumb-46":"images/original/thumb-46.jpg","img-47":"images/original/img-47.webp","thumb-47":"images/original/thumb-47.webp","img-48":"images/original/img-48.webp","thumb-48":"images/original/thumb-48.webp"};
  function imagePath(token){
    var match = /^(img|thumb)-(\d+)$/.exec(token || "");
    if(!match) return "";
    var num = Number(match[2]);
    if(document.documentElement.getAttribute("data-theme")==="icon" && num>=1 && num<=48){
      return "images/icons/" + String(num).padStart(2,"0") + (match[1]==="thumb" ? "-thumb" : "") + ".webp";
    }
    return originalImagePaths[token] || "";
  }
  function resetImageLoader(){
    if(imageObserver){ imageObserver.disconnect(); imageObserver = null; }
  }
  function setImageSource(img, force){
    if(!img.isConnected || (!force && img.hasAttribute("src"))) return;
    var src = imagePath(img.dataset.image);
    if(src) img.src = src;
  }
  function loadVisibleImages(){
    var images = document.querySelectorAll("#main img[data-image]");
    if("IntersectionObserver" in window){
      imageObserver = new IntersectionObserver(function(entries, observer){
        entries.forEach(function(entry){
          if(entry.isIntersecting){
            observer.unobserve(entry.target);
            setImageSource(entry.target, false);
          }
        });
      }, {root:document.getElementById("main"), rootMargin:"300px 0px"});
      images.forEach(function(img){ imageObserver.observe(img); });
    } else {
      images.forEach(function(img){ setImageSource(img, false); });
    }
  }

  /* ---------- data load ---------- */
  (function(data){
    state.chapters = data.map(function(c){
      var compressed = c.content;
      var chapter = { num:c.num, title:c.title, chars:c.chars, img:c.img, thumb:c.thumb, imageWidth:c.imageWidth, imageHeight:c.imageHeight, foldedBlob:null };
      Object.defineProperty(chapter, "content", { enumerable:true, configurable:true, get:function(){
        var content = compressed.replace(/[\uE000-\uE1FF]/g, function(ch){ return CONTENT_DICTIONARY[ch.charCodeAt(0) - 0xE000]; });
        compressed = null;
        Object.defineProperty(chapter, "content", { value:content, enumerable:true, configurable:true, writable:true });
        return content;
      }});
      return chapter;
    });
    renderSidebar("");
    route();
  })(EMBEDDED_CHAPTERS_DATA_PLACEHOLDER);

  /* ---------- sidebar ---------- */
  function displayTitle(c){ return c.num===0 ? c.title : ("Nguyên tắc " + c.num + " — " + c.title); }

  function snippetFor(c, foldedQuery){
    var idx = foldedContent(c).indexOf(foldedQuery);
    var titleFolded = foldVN(c.title);
    if(idx === -1 || titleFolded.indexOf(foldedQuery) !== -1) return "";
    var raw = c.title + " " + c.content;
    var start = Math.max(0, idx - 28);
    var snippet = raw.slice(start, idx + foldedQuery.length + 42).trim();
    return (start>0?"…":"") + snippet.replace(/\s+/g," ") + "…";
  }

  function renderSidebar(query){
    var folded = foldVN(query.trim());
    var html = "";
    var any = false;
    state.chapters.forEach(function(c){
      var match = !folded || foldedContent(c).indexOf(folded) !== -1;
      if(!match) return;
      any = true;
      if(c.num === 0) html += '<div class="side-group-label">Mở đầu</div>';
      if(c.num === 1) html += '<div class="side-group-label">48 Nguyên tắc</div>';
      var snip = folded ? snippetFor(c, folded) : "";
      html += '<button class="side-item" data-num="'+c.num+'">'
            + '<span class="side-num">'+String(c.num).padStart(2,"0")+'</span>'
            + '<span><span class="side-title">'+escapeHtml(c.title)+'</span>'
            + (snip ? '<span class="side-snippet">'+escapeHtml(snip)+'</span>' : '')
            + '</span></button>';
    });
    if(!any) html = '<div class="side-empty">Không tìm thấy nội dung phù hợp.</div>';
    sidebarList.innerHTML = html;
    if(!folded || foldVN(truthsTitle).indexOf(folded) !== -1) sidebarList.prepend(truthsNav);
    restoreScrollPosition(sidebarScrollKey, sidebarList);
    sidebarList.querySelectorAll(".side-item[data-num]").forEach(function(btn){
      btn.addEventListener("click", function(){
        closeDrawer();
        navigate(btn.getAttribute("data-num"));
      });
    });
    markActive();
  }

  function markActive(){
    sidebar.querySelectorAll(".side-item").forEach(function(btn){
      btn.classList.toggle("active", state.current && btn.getAttribute("data-num") === String(state.current.num));
    });
    truthsNav.classList.toggle("active", mainView === "truths");
    if(mainView === "truths") truthsNav.setAttribute("aria-current", "page");
    else truthsNav.removeAttribute("aria-current");
  }

  var searchInput = document.getElementById("search");
  var searchTimer;
  truthsNav.addEventListener("click", function(){
    searchInput.value = "";
    renderSidebar("");
    closeDrawer();
    navigate("su-that");
  });
  searchInput.addEventListener("input", function(){
    clearTimeout(searchTimer);
    var q = searchInput.value;
    if(!q.trim()){
      renderSidebar(q);
      route();
      return;
    }
    searchTimer = setTimeout(function(){
      renderSidebar(q);
      renderSearch(q);
      state.current = null;
      markActive();
    }, 100);
  });

  /* ---------- dedicated search-results view (matches title OR full content) ---------- */
  function renderSearch(query){
    flushScrollPositions();
    mainView = "search";
    resetImageLoader();
    var folded = foldVN(query.trim());
    var matches = state.chapters.filter(function(c){ return foldedContent(c).indexOf(folded) !== -1; });
    var html = '<div class="home-wrap"><div class="home-hero">'
      + '<div class="home-eyebrow">Kết quả tìm kiếm</div>'
      + '<h1>“' + escapeHtml(query.trim()) + '”</h1>'
      + '<p>' + matches.length + ' nguyên tắc có chứa từ khóa này trong tiêu đề hoặc nội dung.</p>'
      + '</div>';
    if(!matches.length){
      html += '<p style="color:var(--ink-muted)">Không tìm thấy nội dung phù hợp. Thử một từ khóa khác.</p>';
    } else {
      html += '<div class="search-list">' + matches.map(function(c){
        var snip = snippetFor(c, folded);
        return '<button class="search-item" data-num="'+c.num+'">'
          + '<span class="card-num">'+String(c.num).padStart(2,"0")+'</span>'
          + '<span><span class="card-title">'+escapeHtml(c.title)+'</span>'
          + (snip ? '<span class="side-snippet">'+escapeHtml(snip)+'</span>' : '')
          + '</span></button>';
      }).join("") + '</div>';
    }
    html += '</div>';
    document.getElementById("main").innerHTML = html;
    document.querySelectorAll(".search-item").forEach(function(btn){
      btn.addEventListener("click", function(){
        searchInput.value = ""; renderSidebar(""); closeDrawer();
        navigate(btn.getAttribute("data-num"));
      });
    });
  }

  /* ---------- routing ---------- */
  function navigate(hash){
    if(location.hash.replace("#","") === hash){ route(); }
    else { location.hash = hash; }
  }
  window.addEventListener("hashchange", route);

  function route(){
    clearTimeout(searchTimer);
    if(!state.chapters.length) return;
    flushScrollPositions();
    var h = location.hash.replace("#","");
    if(h === "su-that"){
      state.current = null;
      renderTruths();
      markActive();
      return;
    }
    var num = parseFloat(h);
    var c = state.chapters.find(function(ch){ return ch.num === num; });
    if(c){ renderChapter(c); mainEl.scrollTop = 0; }
    else { renderHome(); state.current=null; }
    markActive();
  }

  var lawDialog = document.getElementById("lawDialog");
  var lawDialogKicker = document.getElementById("lawDialogKicker");
  var lawDialogTitle = document.getElementById("lawDialogTitle");
  var lawDialogBody = document.getElementById("lawDialogBody");
  var activeLawDialogChapter = null;
  var lawDialogTruthPosition = null;

  function closeLawDialog(){
    if(!lawDialog.open) return;
    lawDialog.close();
    if(lawDialogTruthPosition && mainView === "truths"){
      pendingTruthAnchor = lawDialogTruthPosition;
      applyTruthAnchor(pendingTruthAnchor);
      saveMainScrollPosition();
    }
    lawDialogTruthPosition = null;
  }

  function openLawDialog(chapter){
    if(mainView === "truths"){
      saveMainScrollPosition();
      lawDialogTruthPosition = readScrollPosition(truthsScrollKey);
    } else lawDialogTruthPosition = null;
    var analysis = LAW_ANALYSIS[String(chapter.num)];
    var sections = analysis ? analysis.sections : [{
      label: chapter.num === 0 ? "Mở đầu" : "Công cụ",
      body: chapter.content
    }];
    lawDialogKicker.textContent = chapter.num === 0 ? "Mở đầu"
      : chapter.num === 0.5 ? "Công cụ" : "Law " + chapter.num + " / 48";
    lawDialogTitle.textContent = analysis ? analysis.title : chapter.title;
    lawDialogBody.innerHTML = sections.map(function(section){
      var body = section.body
        .replace(/(^|\n)(\d+)\.\s+/g, "$1**$2.** ")
        .replace(/\n(?=\*\*\d+\.\*\*)/g, "\n\n");
      return '<section class="law-summary-section"><h3>'+escapeHtml(section.label)+'</h3>'
        + '<div class="law-summary-content">'+renderMD(body)+'</div></section>';
    }).join("");
    lawDialogBody.scrollTop = 0;
    activeLawDialogChapter = chapter;
    lawDialog.showModal();
  }

  document.getElementById("lawDialogClose").addEventListener("click", closeLawDialog);
  document.getElementById("lawDialogCloseBottom").addEventListener("click", closeLawDialog);
  document.getElementById("lawDialogDetails").addEventListener("click", function(){
    if(!activeLawDialogChapter) return;
    var number = String(activeLawDialogChapter.num);
    closeLawDialog();
    navigate(number);
  });
  lawDialog.addEventListener("click", function(event){
    if(event.target === lawDialog) closeLawDialog();
  });
  lawDialog.addEventListener("cancel", function(event){
    event.preventDefault();
    closeLawDialog();
  });

  /* ---------- home ---------- */
  function renderHome(){
    mainView = "home";
    resetImageLoader();
    var cards = state.chapters.map(function(c){
      var thumb = c.thumb ? "thumb" : "img";
      var number = String(c.num).padStart(2,"0");
      var visual = c.img
        ? '<span class="card-thumb"><img data-image="'+thumb+'-'+c.num+'" width="460" height="220" alt="" decoding="async" fetchpriority="low"></span>'
        : '<span class="card-fallback" aria-hidden="true">'+number+'</span>';
      return '<button class="card" type="button" data-num="'+c.num+'" aria-label="Xem '+escapeHtml(c.title)+'">'
           + visual
           + '<span class="card-copy"><span class="card-num">'+number+'</span>'
           + '<span class="card-title">'+escapeHtml(c.title)+'</span></span></button>';
    }).join("");
    document.getElementById("main").innerHTML =
      '<div class="home-wrap">'
      + '<div class="home-hero">'
      + '<div class="home-eyebrow">Robert Greene &amp; Joost Elffers</div>'
      + '<h1>The 48 Laws of Power</h1>'
      + '</div>'
      + '<div class="grid">'
      + '<button class="card truths-card" id="truthsHomeBtn" type="button" aria-label="Xem Những sự thật về quyền lực và quan hệ">'
      + '<span class="card-thumb"><img src="images/truths.jpg" width="1080" height="596" alt="" decoding="async" loading="lazy"></span>'
      + '<span class="card-copy"><span class="card-num">88 mục</span><span class="card-title">Những sự thật về quyền lực và quan hệ</span></span></button>'
      + cards + '</div>'
      + '</div>';
    document.getElementById("truthsHomeBtn").addEventListener("click", function(){ navigate("su-that"); });
    document.querySelectorAll(".card[data-num]").forEach(function(btn){
      btn.addEventListener("click", function(){
        var chapter = state.chapters.find(function(c){ return String(c.num) === btn.getAttribute("data-num"); });
        if(chapter) openLawDialog(chapter);
      });
    });
    restoreScrollPosition(homeScrollKey, mainEl);
    loadVisibleImages();
  }


  function renderTruths(){
    mainView = "truths";
    resetImageLoader();
    mainEl.innerHTML = '<div class="reader truths-reader">'
      + '<div class="reader-top">'
      + '<button class="crumb" id="truthsHome"><svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>Home</button>'
      + '<span class="progress">88 mục</span>'
      + '<div class="font-ctl"><button id="truthsFontDown" aria-label="Chữ nhỏ hơn">A−</button><button id="truthsFontUp" aria-label="Chữ lớn hơn">A+</button></div>'
      + '</div>'
      + '<div class="reader-head"><h1>Những sự thật về quyền lực và quan hệ</h1></div>'
      + '<input class="truths-search" id="truthsSearch" type="search" placeholder="Tìm trong 88 mục…" aria-label="Tìm trong 88 mục" autocomplete="off">'
      + '<p class="truths-count" id="truthsCount" aria-live="polite"></p>'
      + '<div class="truths-list">'
      + TRUTHS.map(function(item){
        var reference = escapeHtml(item.reference).replace(/\bLaw\s+(\d{1,2})\b/g, function(label, number){
          return '<a href="#'+number+'" aria-label="Xem Law '+number+'">'+label+'</a>';
        });
        reference = reference.replace(/^Liên hệ:\s*/, '');
        return '<article class="truth-entry"><button class="truth-rel-toggle" type="button" aria-expanded="false" aria-controls="truth-ref-'+item.num+'">'
          + '<span class="truth-statement"><span class="truth-number">'
          + item.num + '.</span><span class="truth-text">'+escapeHtml(item.text)+'</span></span>'
          + '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>'
          + '<div class="truth-rel-panel" id="truth-ref-'+item.num+'"><div class="truth-rel-inner">'
          + '<p class="truth-reference">'+reference+'</p></div></div></article>';
      }).join("")
      + '</div><p class="truth-empty" id="truthsEmpty" hidden>Không tìm thấy mục phù hợp.</p></div>';
    document.getElementById("truthsHome").addEventListener("click", function(){ navigate(""); });
    document.getElementById("truthsFontDown").addEventListener("click", function(){
      state.fontStep=Math.max(-3,state.fontStep-1); lsSet(fontStepKey(),state.fontStep); applyFontScale();
    });
    document.getElementById("truthsFontUp").addEventListener("click", function(){
      state.fontStep=Math.min(4,state.fontStep+1); lsSet(fontStepKey(),state.fontStep); applyFontScale();
    });
    var input = document.getElementById("truthsSearch");
    var entries = mainEl.querySelectorAll(".truth-entry");
    function filterTruths(){
      var query = foldVN(input.value.trim());
      var count = 0;
      TRUTHS.forEach(function(item, index){
        var match = !query || foldVN(item.num + " " + item.text + " " + item.reference).indexOf(query) !== -1;
        entries[index].hidden = !match;
        if(match) count++;
      });
      document.getElementById("truthsCount").textContent = count + " / " + TRUTHS.length + " mục";
      document.getElementById("truthsEmpty").hidden = count !== 0;
    }
    input.addEventListener("input", function(){
      filterTruths();
      scheduleMainScrollSave();
    });
    mainEl.querySelector(".truths-list").addEventListener("click", function(event){
      var link = event.target.closest(".truth-reference a");
      if(link){
        if(event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        var chapter = state.chapters.find(function(c){ return String(c.num) === link.getAttribute("href").slice(1); });
        if(chapter){
          event.preventDefault();
          openLawDialog(chapter);
        }
        return;
      }
      if(!window.matchMedia("(max-width:640px)").matches) return;
      var entry = event.target.closest(".truth-entry");
      if(!entry) return;
      var button = entry.querySelector(".truth-rel-toggle");
      var panel = entry.querySelector(".truth-rel-panel");
      var expanded = button.getAttribute("aria-expanded") !== "true";
      button.setAttribute("aria-expanded", String(expanded));
      panel.classList.toggle("is-open", expanded);
      syncTruthPanels();
      scheduleMainScrollSave();
    });
    var saved = readScrollPosition(truthsScrollKey);
    if(saved){
      if(typeof saved.query === "string") input.value = saved.query;
      if(Array.isArray(saved.expanded)){
        entries.forEach(function(entry){
          var button = entry.querySelector(".truth-rel-toggle");
          var expanded = saved.expanded.indexOf(button.getAttribute("aria-controls")) !== -1;
          button.setAttribute("aria-expanded", String(expanded));
          entry.querySelector(".truth-rel-panel").classList.toggle("is-open", expanded);
        });
      }
    }
    filterTruths();
    syncTruthPanels();
    restoreScrollPosition(truthsScrollKey, mainEl);
    pendingTruthAnchor = saved;
    applyTruthAnchor(pendingTruthAnchor);
  }

  function syncTruthPanels(){
    if(mainView !== "truths") return;
    var mobile = window.matchMedia("(max-width:640px)").matches;
    mainEl.querySelectorAll(".truth-entry").forEach(function(entry){
      var button = entry.querySelector(".truth-rel-toggle");
      var panel = entry.querySelector(".truth-rel-panel");
      button.disabled = !mobile;
      var hidden = mobile && button.getAttribute("aria-expanded") !== "true";
      panel.inert = hidden;
      if(hidden) panel.setAttribute("aria-hidden", "true");
      else panel.removeAttribute("aria-hidden");
    });
  }
  window.addEventListener("resize", syncTruthPanels);

  /* ---------- reader ---------- */
  function renderChapter(c){
    mainView = "chapter";
    resetImageLoader();
    state.current = c;
    var idx = state.chapters.indexOf(c);
    var prev = state.chapters[idx-1];
    var next = state.chapters[idx+1];
    var keyLines = extractKeyLines(c.content);
    var bodyHtml = c.num === 0 ? renderMD(c.content) : c.num === 0.5 ? renderChapter05(c.content) : renderPrinciple(c.content);
    document.getElementById("main").innerHTML =
      '<div class="reader">'
      + '<div class="reader-top">'
        + '<button class="crumb" id="toHome"><svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>Home</button>'
        + '<div class="progress">'+(c.num===0?"Mở đầu":(c.num===0.5?"Công cụ":("Law "+c.num+" / 48")))+'</div>'
        + '<div style="display:flex;align-items:center;gap:.5rem">'
        + (keyLines.length ? '<button class="icon-btn" id="keyBtn" aria-label="Xem các câu chốt" title="Câu chốt nổi bật"><svg viewBox="0 0 24 24"><path d="M12 3l2.9 6.1 6.6.9-4.8 4.6 1.2 6.6L12 18l-5.9 3.2L7.3 14.6 2.5 10l6.6-.9L12 3z"/></svg></button>' : '')
        + '<div class="font-ctl"><button id="fontDown" aria-label="Chữ nhỏ hơn">A−</button><button id="fontUp" aria-label="Chữ lớn hơn">A+</button></div>'
        + '</div>'
      + '</div>'
      + '<div class="reader-head">'
        + '<div class="reader-num">'+String(c.num).padStart(2,"0")+'</div>'
        + '<h1>'+escapeHtml(c.title)+'</h1>'
      + '</div>'
      + (c.img ? '<div class="reader-image"><img data-image="img-'+c.num+'" width="'+c.imageWidth+'" height="'+c.imageHeight+'" alt="" id="chapterImg" decoding="async"></div>' : '')
      + (keyLines.length ? '<div class="key-panel" id="keyPanel" hidden><div class="key-panel-title">Những câu chốt trong nguyên tắc này</div><ul>'+keyLines.map(function(t){return '<li>'+escapeHtml(t)+'</li>';}).join('')+'</ul></div>' : '')
      + '<div class="chapter-body">'+bodyHtml+'</div>'
      + '<div class="reader-nav">'
        + (prev ? '<button class="nav-link prev" id="prevBtn"><small>← Trước</small><span>'+escapeHtml(prev.title)+'</span></button>' : '<div style="flex:1"></div>')
        + (next ? '<button class="nav-link next" id="nextBtn"><small>Tiếp →</small><span>'+escapeHtml(next.title)+'</span></button>' : '<div style="flex:1"></div>')
      + '</div>'
      + '</div>';
    document.getElementById("toHome").addEventListener("click", function(){ navigate(""); });
    if(prev) document.getElementById("prevBtn").addEventListener("click", function(){ navigate(String(prev.num)); });
    if(next) document.getElementById("nextBtn").addEventListener("click", function(){ navigate(String(next.num)); });
    document.getElementById("fontDown").addEventListener("click", function(){ state.fontStep=Math.max(-3,state.fontStep-1); lsSet(fontStepKey(),state.fontStep); applyFontScale(); });
    document.getElementById("fontUp").addEventListener("click", function(){ state.fontStep=Math.min(4,state.fontStep+1); lsSet(fontStepKey(),state.fontStep); applyFontScale(); });
    var keyBtn = document.getElementById("keyBtn");
    if(keyBtn) keyBtn.addEventListener("click", function(){
      var panel = document.getElementById("keyPanel");
      panel.hidden = !panel.hidden;
      if(!panel.hidden) panel.scrollIntoView({block:"nearest"});
    });
    var chapterImg = document.getElementById("chapterImg");
    if(chapterImg) chapterImg.addEventListener("click", function(){ if(chapterImg.hasAttribute("src")) openLightbox(chapterImg.src); });
    loadVisibleImages();
  }

  /* ---------- lightbox (click-to-zoom) ---------- */
  function openLightbox(src){
    var box = document.createElement("div");
    box.className = "lightbox";
    box.innerHTML = '<img src="'+src+'" alt="">';
    box.addEventListener("click", function(){ box.remove(); });
    document.body.appendChild(box);
  }

  function warmSearchIndex(){
    var i = 0;
    function run(deadline){
      var end = performance.now() + 6;
      do { foldedContent(state.chapters[i++]); }
      while(i < state.chapters.length && performance.now() < end && (!deadline || deadline.timeRemaining() > 1));
      if(i < state.chapters.length) schedule();
    }
    function schedule(){
      if("requestIdleCallback" in window) requestIdleCallback(run, { timeout:1000 });
      else setTimeout(run, 0);
    }
    schedule();
  }
  warmSearchIndex();

  /* ---------- gỡ màn chờ khi giao diện đã sẵn sàng ---------- */
  (function revealWhenReady(){
    var boot = document.getElementById("boot-style");
    if(!boot) return;
    function loaded(link){
      return new Promise(function(resolve){
        if(!link || link.sheet) return resolve();
        link.addEventListener("load", resolve);
        link.addEventListener("error", resolve);
      });
    }
    var styles = loaded(document.querySelector('link[href="css/app.css"]'));
    var fonts = loaded(document.querySelector('link[href*="fonts.googleapis.com"]')).then(function(){
      void document.body.offsetHeight; // buộc dàn trang để trình duyệt yêu cầu font trước khi chờ
      return document.fonts && document.fonts.ready;
    });
    var images = styles.then(function(){
      return Promise.all(Array.prototype.filter.call(document.images, function(img){
        var r = img.getBoundingClientRect();
        return r.width && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
      }).map(function(img){
        if(img.dataset.image) setImageSource(img);
        img.loading = "eager";
        return img.decode ? img.decode().catch(function(){}) : null;
      }));
    });
    // Font và ảnh chỉ được chờ tối đa 1,2 giây để mạng chậm không giữ trang trống.
    var limit = styles.then(function(){ return new Promise(function(resolve){ setTimeout(resolve, 1200); }); });
    Promise.all([styles, Promise.race([Promise.all([fonts, images]), limit])]).then(function(){
      requestAnimationFrame(function(){ boot.remove(); });
    });
  })();

})();
