// =========================================================================
//  PHOTO PRO & OFFLINE ENGINE (Tienda K&A - APK Web Sin Internet)
//  Bibliotecas: JSZip, FileSaver, Viewer.js, Fuse.js, SweetAlert2,
//               LocalForage (IndexedDB) y html2canvas
// =========================================================================

(function () {
  var viewerInstance = null;

  // Configurar LocalForage (IndexedDB) + Dexie.js Vault (Bóveda Offline de Fotos)
  var vaultDB = null;
  if (window.Dexie) {
    vaultDB = new Dexie('PrimeraManoVaultDB');
    vaultDB.version(1).stores({
      catalogo: 'key, updatedAt',
      fotos: 'url, size, savedAt'
    });
  }

  async function actualizarContadorBoveda() {
    if (!vaultDB) return;
    try {
      var count = await vaultDB.fotos.count();
      var btn = document.getElementById('btn-cache-offline');
      if (btn && count > 0) {
        btn.innerHTML = '<i class="fa-solid fa-database"></i> ' + count + ' Fotos Offline';
      }
    } catch (e) {}
  }

  window.obtenerFotoDesdeBoveda = async function (url) {
    if (vaultDB) {
      try {
        var rec = await vaultDB.fotos.get(url);
        if (rec && rec.blob) return rec.blob;
      } catch (e) {}
    }
    var r = await fetch(url);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.blob();
  };

  if (window.localforage) {
    localforage.config({
      name: 'PrimeraManoGestoresDB',
      storeName: 'catalogo_offline'
    });
  }
  window.addEventListener('DOMContentLoaded', actualizarContadorBoveda);

  // Indicador de estado Online / Offline
  function actualizarEstadoRed() {
    var dot = document.getElementById('offline-dot');
    var txt = document.getElementById('offline-status-text');
    if (!dot || !txt) return;
    if (navigator.onLine) {
      dot.style.background = '#25D366';
      dot.style.boxShadow = '0 0 8px #25D366';
      txt.textContent = 'En línea';
    } else {
      dot.style.background = '#ffaa00';
      dot.style.boxShadow = '0 0 8px #ffaa00';
      txt.textContent = 'Modo Offline';
    }
  }
  window.addEventListener('online', actualizarEstadoRed);
  window.addEventListener('offline', actualizarEstadoRed);
  window.addEventListener('DOMContentLoaded', actualizarEstadoRed);

  function toast(icon, title) {
    if (window.Swal) {
      Swal.fire({
        toast: true,
        position: 'top',
        icon: icon,
        title: title,
        showConfirmButton: false,
        timer: 2200,
        background: '#151515',
        color: '#fff'
      });
    } else {
      console.log(title);
    }
  }

  // 1. ZOOM HD con Viewer.js (pellizcar, rotar, pantalla completa)
  window.abrirZoomHD = function () {
    var img = document.getElementById('product-detail-img');
    if (!img || !img.src) return;
    if (!window.Viewer) {
      window.open(img.src, '_blank');
      return;
    }
    if (viewerInstance) {
      viewerInstance.destroy();
      viewerInstance = null;
    }
    viewerInstance = new Viewer(img, {
      inline: false,
      navbar: false,
      title: true,
      toolbar: {
        zoomIn: 1,
        zoomOut: 1,
        oneToOne: 1,
        reset: 1,
        rotateLeft: 1,
        rotateRight: 1
      },
      hidden: function () {
        if (viewerInstance) {
          viewerInstance.destroy();
          viewerInstance = null;
        }
      }
    });
    viewerInstance.show();
  };

  // Click directo en la foto grande abre Zoom HD
  window.addEventListener('DOMContentLoaded', function () {
    var img = document.getElementById('product-detail-img');
    if (img) {
      img.style.cursor = 'zoom-in';
      img.addEventListener('click', function () {
        window.abrirZoomHD();
      });
    }
  });

  // 2. DESCARGAR TODAS LAS FOTOS DEL PRODUCTO EN ZIP (JSZip + FileSaver)
  window.descargarTodasFotosZip = async function () {
    if (typeof productoActual === 'undefined' || !productoActual) return;
    var fotos = typeof obtenerFotosProducto === 'function' ? obtenerFotosProducto(productoActual) : [];
    if (!fotos.length) {
      toast('warning', 'Este producto no tiene fotos');
      return;
    }

    if (!window.JSZip || !window.saveAs) {
      toast('error', 'Bibliotecas ZIP aún cargando...');
      return;
    }

    var nombreBase = (productoActual.name || 'producto')
      .replace(/[^a-zA-Z0-9áéíóúñÁÉÍÓÚÑ\s_-]/g, '')
      .replace(/\s+/g, '_')
      .substring(0, 40);

    if (window.Swal) {
      Swal.fire({
        title: 'Empaquetando fotos...',
        text: 'Preparando ' + fotos.length + ' foto(s) en ZIP',
        allowOutsideClick: false,
        background: '#151515',
        color: '#fff',
        didOpen: function () { Swal.showLoading(); }
      });
    }

    try {
      var zip = new JSZip();
      var added = 0;
      for (var i = 0; i < fotos.length; i++) {
        var url = fotos[i];
        var resp = await fetch(url);
        if (!resp.ok) continue;
        var blob = await resp.blob();
        var ext = (url.split('.').pop() || 'webp').split('?')[0].toLowerCase();
        if (ext.length > 5) ext = 'webp';
        zip.file(nombreBase + '_foto_' + (i + 1) + '.' + ext, blob);
        added++;
      }

      if (added === 0) throw new Error('No se pudieron leer las fotos');
      var zipBlob = await zip.generateAsync({ type: 'blob' });
      saveAs(zipBlob, nombreBase + '_fotos.zip');
      if (window.Swal) Swal.close();
      toast('success', 'ZIP descargado (' + added + ' fotos)');
    } catch (err) {
      if (window.Swal) Swal.close();
      toast('error', 'Error creando ZIP: ' + err.message);
    }
  };

  // 3. EXPORTAR FICHA COMPLETA COMO IMAGEN PNG (html2canvas + FileSaver)
  window.descargarFichaImagen = async function () {
    var target = document.getElementById('product-detail-content');
    if (!target || !window.html2canvas) {
      toast('warning', 'Generador de ficha no disponible');
      return;
    }

    toast('info', 'Generando ficha PNG...');
    try {
      var canvas = await html2canvas(target, {
        backgroundColor: '#0d0d0d',
        useCORS: true,
        scale: 2
      });
      canvas.toBlob(function (blob) {
        if (!blob) return;
        var nombre = (typeof productoActual !== 'undefined' && productoActual && productoActual.name)
          ? productoActual.name.replace(/[^a-zA-Z0-9áéíóúñÁÉÍÓÚÑ\s_-]/g, '').replace(/\s+/g, '_').substring(0, 40)
          : 'ficha_producto';
        if (window.saveAs) {
          saveAs(blob, nombre + '_ficha.png');
        } else {
          var a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = nombre + '_ficha.png';
          a.click();
        }
        toast('success', 'Ficha PNG descargada');
      }, 'image/png');
    } catch (err) {
      toast('error', 'No se pudo generar la ficha');
    }
  };

  // 4. PRE-CACHEAR TODO EL CATÁLOGO DE FOTOS PARA USO 100% SIN INTERNET
  window.descargarCatalogoOffline = async function () {
    if (!('caches' in window)) {
      toast('error', 'Tu navegador no soporta caché offline');
      return;
    }

    try {
      var resp = await fetch('./products.json', { cache: 'no-store' });
      var data = await resp.json();

      // Guardar catálogo en IndexedDB (LocalForage)
      if (window.localforage) {
        await localforage.setItem('products_json', data);
        await localforage.setItem('last_offline_sync', new Date().toISOString());
      }

      // Recolectar todas las URLs de imágenes
      var urlsSet = new Set();
      function recolectar(obj) {
        if (!obj) return;
        if (typeof obj === 'string') {
          if (/\.(webp|png|jpg|jpeg|gif)(\?.*)?$/i.test(obj)) {
            urlsSet.add(obj);
          }
          return;
        }
        if (Array.isArray(obj)) {
          obj.forEach(recolectar);
          return;
        }
        if (typeof obj === 'object') {
          Object.keys(obj).forEach(function (k) { recolectar(obj[k]); });
        }
      }
      recolectar(data);

      var urls = Array.from(urlsSet);
      var total = urls.length;
      if (total === 0) {
        toast('info', 'Catálogo guardado para uso offline');
        return;
      }

      if (window.Swal) {
        Swal.fire({
          title: 'Guardando fotos offline...',
          html: '<div id="swal-offline-prog" style="color:#d4af37;font-weight:700;">0 / ' + total + ' fotos</div>',
          allowOutsideClick: false,
          background: '#151515',
          color: '#fff',
          didOpen: function () { Swal.showLoading(); }
        });
      }

      var cache = await caches.open('pm-fotos-offline-permanent');
      var ok = 0;
      var nuevas = 0;
      var yaExistian = 0;
      var totalBytes = 0;
      var batchSize = 6;
      for (var i = 0; i < urls.length; i += batchSize) {
        var batch = urls.slice(i, i + batchSize);
        await Promise.all(batch.map(async function (u) {
          try {
            // Sincronización diferencial: si ya está en Dexie.js, NO gastar datos ni sobrescribir
            if (vaultDB) {
              var existingRec = await vaultDB.fotos.get(u);
              if (existingRec && existingRec.blob) {
                totalBytes += existingRec.size || existingRec.blob.size || 0;
                yaExistian++;
                ok++;
                return;
              }
            }
            var blob = null;
            var existing = await caches.match(u);
            if (!existing) {
              var r = await fetch(u);
              if (r && r.ok) {
                await cache.put(u, r.clone());
                blob = await r.blob();
                nuevas++;
              }
            } else {
              blob = await existing.blob();
              yaExistian++;
            }
            if (blob && vaultDB) {
              totalBytes += blob.size || 0;
              await vaultDB.fotos.put({ url: u, blob: blob, size: blob.size || 0, savedAt: Date.now() });
            }
            ok++;
          } catch (e) {}
        }));
        var progEl = document.getElementById('swal-offline-prog');
        if (progEl) progEl.textContent = ok + ' / ' + total + ' fotos (' + (totalBytes / 1048576).toFixed(1) + ' MB)';
      }

      if (vaultDB) {
        await vaultDB.catalogo.put({ key: 'products_json', data: data, updatedAt: Date.now() });
      }
      actualizarContadorBoveda();

      if (window.Swal) {
        Swal.fire({
          icon: 'success',
          title: '¡Bóveda Sincronizada Sin Pérdidas!',
          text: 'Total: ' + ok + ' fotos (' + (totalBytes / 1048576).toFixed(1) + ' MB). Nuevas: ' + nuevas + ' | Conservadas: ' + yaExistian + '. Tus datos y vales están intactos.',
          confirmButtonColor: '#d4af37',
          background: '#151515',
          color: '#fff'
        });
      }
    } catch (err) {
      if (window.Swal) Swal.close();
      toast('error', 'Error guardando offline: ' + err.message);
    }
  };

  // 5. DESCARGAR CATEGORÍA COMPLETA EN ZIP (JSZip + FileSaver + SweetAlert2)
  window.descargarCategoriaZip = async function (secKey, secTitulo) {
    if (typeof productosData === 'undefined' || !productosData[secKey]) return;
    if (!window.JSZip || !window.saveAs) {
      toast('error', 'Bibliotecas ZIP aún cargando...');
      return;
    }

    var productos = productosData[secKey];
    var items = [];
    productos.forEach(function (p) {
      var fotos = typeof obtenerFotosProducto === 'function' ? obtenerFotosProducto(p) : [];
      fotos.forEach(function (url, idx) {
        items.push({ name: p.name || 'producto', url: url, idx: idx + 1 });
      });
    });

    if (!items.length) {
      toast('warning', 'No hay fotos en esta categoría');
      return;
    }

    if (window.Swal) {
      Swal.fire({
        title: 'Empaquetando ' + secTitulo,
        html: '<div id="swal-cat-prog" style="color:#d4af37;font-weight:700;">0 / ' + items.length + ' fotos</div>',
        allowOutsideClick: false,
        background: '#151515',
        color: '#fff',
        didOpen: function () { Swal.showLoading(); }
      });
    }

    try {
      var zip = new JSZip();
      var added = 0;
      for (var i = 0; i < items.length; i++) {
        try {
          var r = await fetch(items[i].url);
          if (!r.ok) continue;
          var blob = await r.blob();
          var base = items[i].name.replace(/[^a-zA-Z0-9áéíóúñÁÉÍÓÚÑ\s_-]/g, '').replace(/\s+/g, '_').substring(0, 35);
          var ext = (items[i].url.split('.').pop() || 'webp').split('?')[0].toLowerCase();
          if (ext.length > 5) ext = 'webp';
          zip.file(base + '_' + items[i].idx + '.' + ext, blob);
          added++;
          var el = document.getElementById('swal-cat-prog');
          if (el) el.textContent = added + ' / ' + items.length + ' fotos';
        } catch (e) {}
      }

      if (added === 0) throw new Error('No se pudieron descargar fotos');
      var zipBlob = await zip.generateAsync({ type: 'blob' });
      saveAs(zipBlob, 'PrimeraMano_' + secKey + '_fotos.zip');
      if (window.Swal) Swal.close();
      toast('success', 'Categoría descargada (' + added + ' fotos)');
    } catch (err) {
      if (window.Swal) Swal.close();
      toast('error', 'Error: ' + err.message);
    }
  };

  // 6. BÚSQUEDA DIFUSA INTELIGENTE OFFLINE (Fuse.js)
  var fuseIndex = null;
  window.inicializarIndiceFuse = function (data) {
    if (!window.Fuse || !data) return;
    var todos = [];
    Object.keys(data).forEach(function (secKey) {
      if (Array.isArray(data[secKey])) {
        data[secKey].forEach(function (p) {
          todos.push({ id: String(p.id), name: p.name || '', description: p.description || '', descripcion_larga: p.descripcion_larga || '' });
        });
      }
    });
    fuseIndex = new Fuse(todos, {
      keys: ['name', 'description', 'descripcion_larga'],
      threshold: 0.35,
      ignoreLocation: true
    });
  };

  // Mejorar filtrarProductos con Fuse.js (tolera errores de escritura y acentos)
  var originalFiltrar = window.filtrarProductos;
  window.filtrarProductos = function () {
    var input = document.getElementById('buscar-producto');
    var q = input ? input.value.trim() : '';
    if (!q || !fuseIndex) {
      if (typeof originalFiltrar === 'function') originalFiltrar();
      return;
    }
    var resultados = fuseIndex.search(q);
    var idsMatch = new Set(resultados.map(function (r) { return r.item.id; }));
    var cards = document.querySelectorAll('.producto');
    cards.forEach(function (card) {
      var id = card.getAttribute('data-id');
      card.style.display = idsMatch.has(String(id)) ? '' : 'none';
    });
  };
  // 7. COMPARTIR FOTO COMPRIMIDA DIRECTO A WHATSAPP (browser-image-compression + Web Share API)
  window.compartirFotoWhatsApp = async function () {
    if (typeof productoActual === 'undefined' || !productoActual) return;
    var fotos = typeof obtenerFotosProducto === 'function' ? obtenerFotosProducto(productoActual) : [];
    var idx = typeof fotoActualIndex !== 'undefined' ? fotoActualIndex : 0;
    var url = fotos[idx] || fotos[0];
    if (!url) return;

    try {
      toast('info', 'Optimizando foto para WhatsApp...');
      var blob = await window.obtenerFotoDesdeBoveda(url);
      var nombre = (productoActual.name || 'producto')
        .replace(/[^a-zA-Z0-9áéíóúñÁÉÍÓÚÑ\s_-]/g, '')
        .replace(/\s+/g, '_')
        .substring(0, 40);

      // Comprimir con browser-image-compression si está disponible (rápido para datos móviles)
      var finalFile = new File([blob], nombre + '.jpg', { type: blob.type || 'image/jpeg' });
      if (window.imageCompression) {
        try {
          var compressed = await window.imageCompression(finalFile, {
            maxSizeMB: 0.35,
            maxWidthOrHeight: 1280,
            useWebWorker: false,
            fileType: 'image/jpeg'
          });
          finalFile = new File([compressed], nombre + '.jpg', { type: 'image/jpeg' });
        } catch (e) {}
      }

      var texto = '📦 ' + productoActual.name + '\n💰 ' + (productoActual.description || '') + '\n✨ Tienda K&A';
      if (navigator.canShare && navigator.canShare({ files: [finalFile] })) {
        await navigator.share({
          title: productoActual.name,
          text: texto,
          files: [finalFile]
        });
        toast('success', '¡Listo para enviar!');
      } else if (window.saveAs) {
        saveAs(finalFile, nombre + '_WA.jpg');
        toast('success', 'Foto optimizada descargada (lista para WhatsApp)');
      }
    } catch (err) {
      if (err && err.name !== 'AbortError') {
        toast('error', 'Error preparando foto: ' + err.message);
      }
    }
  };

  // 8. GENERAR FICHA PROFESIONAL EN PDF (jsPDF 2.5.1 + Bóveda Offline)
  window.descargarFichaPDF = async function () {
    if (typeof productoActual === 'undefined' || !productoActual) return;
    if (!window.jspdf || !window.jspdf.jsPDF) {
      toast('error', 'Biblioteca jsPDF aún cargando...');
      return;
    }

    toast('info', 'Generando Ficha PDF...');
    try {
      var jsPDF = window.jspdf.jsPDF;
      var doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

      // Fondo oscuro elegante + encabezado dorado
      doc.setFillColor(13, 13, 13);
      doc.rect(0, 0, 210, 297, 'F');
      doc.setFillColor(212, 175, 55);
      doc.rect(0, 0, 210, 22, 'F');

      doc.setTextColor(0, 0, 0);
      doc.setFontSize(18);
      doc.setFont(undefined, 'bold');
      doc.text('TIENDA K&A - FICHA DE PRODUCTO', 105, 14, { align: 'center' });

      // Título y precio
      doc.setTextColor(212, 175, 55);
      doc.setFontSize(16);
      var tituloLines = doc.splitTextToSize(productoActual.name || 'Producto', 180);
      doc.text(tituloLines, 15, 36);

      var y = 36 + tituloLines.length * 8;
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(14);
      doc.text('Precio: ' + (productoActual.description || 'Consultar'), 15, y);
      y += 10;

      // Foto principal desde bóveda offline o red
      var fotos = typeof obtenerFotosProducto === 'function' ? obtenerFotosProducto(productoActual) : [];
      var idx = typeof fotoActualIndex !== 'undefined' ? fotoActualIndex : 0;
      var url = fotos[idx] || fotos[0];
      if (url) {
        try {
          var blob = await window.obtenerFotoDesdeBoveda(url);
          var imgBitmap = await createImageBitmap(blob);
          var c = document.createElement('canvas');
          c.width = imgBitmap.width;
          c.height = imgBitmap.height;
          c.getContext('2d').drawImage(imgBitmap, 0, 0);
          var dataUrl = c.toDataURL('image/jpeg', 0.88);
          var ratio = Math.min(160 / c.width, 130 / c.height);
          var w = c.width * ratio;
          var h = c.height * ratio;
          doc.addImage(dataUrl, 'JPEG', (210 - w) / 2, y, w, h);
          y += h + 12;
        } catch (e) {}
      }

      // Descripción larga
      doc.setTextColor(210, 210, 210);
      doc.setFontSize(11);
      doc.setFont(undefined, 'normal');
      var desc = productoActual.descripcion_larga || 'Producto disponible en Tienda K&A.';
      var descLines = doc.splitTextToSize(desc, 180);
      doc.text(descLines, 15, y);

      var nombre = (productoActual.name || 'producto')
        .replace(/[^a-zA-Z0-9áéíóúñÁÉÍÓÚÑ\s_-]/g, '')
        .replace(/\s+/g, '_')
        .substring(0, 40);
      doc.save(nombre + '_PrimeraMano.pdf');
      toast('success', 'Ficha PDF descargada');
    } catch (err) {
      toast('error', 'Error generando PDF: ' + err.message);
    }
  };
  // 9. GESTIONAR / VACIAR / ACTUALIZAR / DESCARGAR TODA LA BÓVEDA OFFLINE (Dexie.js + JSZip + SweetAlert2)
  window.gestionarBovedaOffline = async function () {
    if (!window.Swal) return;
    var count = 0;
    var totalBytes = 0;
    if (vaultDB) {
      try {
        var all = await vaultDB.fotos.toArray();
        count = all.length;
        all.forEach(function (f) { totalBytes += (f.size || 0); });
      } catch (e) {}
    }
    var mb = (totalBytes / 1048576).toFixed(2);
    var res = await Swal.fire({
      title: 'Bóveda Offline (Dexie.js)',
      html:
        '<p style="color:#ccc;font-size:0.88rem;margin-bottom:12px;">Fotos guardadas: <strong style="color:#d4af37;">' + count + '</strong><br>Espacio usado: <strong style="color:#25D366;">' + mb + ' MB</strong></p>' +
        '<button id="swal-btn-dl-all-zip" style="width:100%;padding:10px;border-radius:8px;border:none;background:linear-gradient(135deg,#25D366,#128C7E);color:#fff;font-weight:800;font-size:0.85rem;cursor:pointer;margin-bottom:6px;">📦 Descargar TODAS las Fotos (ZIP)</button>',
      showDenyButton: true,
      showCancelButton: true,
      confirmButtonText: '🔄 Actualizar Bóveda',
      denyButtonText: '🗑️ Vaciar Fotos',
      cancelButtonText: 'Cerrar',
      confirmButtonColor: '#d4af37',
      denyButtonColor: '#c62828',
      background: '#151515',
      color: '#fff',
      didOpen: function () {
        var btnAll = document.getElementById('swal-btn-dl-all-zip');
        if (btnAll) {
          btnAll.onclick = function () {
            Swal.close();
            window.descargarTodaLaBovedaZip();
          };
        }
      }
    });

    if (res.isConfirmed) {
      window.descargarCatalogoOffline();
    } else if (res.isDenied) {
      try {
        if (vaultDB) {
          await vaultDB.fotos.clear();
        }
        if ('caches' in window) {
          await caches.delete('pm-fotos-offline-permanent');
          await caches.delete('pm-fotos-offline-v5');
        }
        var btn = document.getElementById('btn-cache-offline');
        if (btn) btn.innerHTML = '<i class="fa-solid fa-cloud-arrow-down"></i> Offline';
        toast('success', 'Solo se limpiaron las fotos (tus datos y vales siguen intactos)');
      } catch (err) {
        toast('error', 'Error vaciando caché: ' + err.message);
      }
    }
  };

  // 9B. DESCARGAR TODAS LAS FOTOS DE LA BÓVEDA EN UN SOLO ZIP (JSZip + Dexie.js + FileSaver)
  window.descargarTodaLaBovedaZip = async function () {
    if (!window.JSZip || !window.saveAs) {
      toast('error', 'Bibliotecas ZIP aún cargando...');
      return;
    }
    try {
      var recs = vaultDB ? await vaultDB.fotos.toArray() : [];
      if (!recs.length) {
        toast('warning', 'Primero pulsa "Sincronizar Nuevas" para llenar la bóveda');
        return;
      }
      if (window.Swal) {
        Swal.fire({
          title: 'Empaquetando Bóveda Completa...',
          html: '<div id="swal-vault-zip-prog" style="color:#d4af37;font-weight:700;">0 / ' + recs.length + ' fotos</div>',
          allowOutsideClick: false,
          background: '#151515',
          color: '#fff',
          didOpen: function () { Swal.showLoading(); }
        });
      }
      var zip = new JSZip();
      for (var i = 0; i < recs.length; i++) {
        var r = recs[i];
        if (!r.blob) continue;
        var cleanName = (r.url.split('/').pop() || ('foto_' + (i + 1) + '.webp')).split('?')[0];
        zip.file(cleanName, r.blob);
        var el = document.getElementById('swal-vault-zip-prog');
        if (el && (i % 5 === 0 || i === recs.length - 1)) {
          el.textContent = (i + 1) + ' / ' + recs.length + ' fotos';
        }
      }
      var zipBlob = await zip.generateAsync({ type: 'blob' });
      saveAs(zipBlob, 'PrimeraMano_Boveda_Completa_' + recs.length + '_fotos.zip');
      if (window.Swal) Swal.close();
      toast('success', 'ZIP completo descargado (' + recs.length + ' fotos)');
    } catch (err) {
      if (window.Swal) Swal.close();
      toast('error', 'Error creando ZIP: ' + err.message);
    }
  };

  // 10. COMPRESOR DE ÚLTIMA GENERACIÓN CON SELECTOR DE CALIDAD (browser-image-compression + Compressor.js + FileSaver)
  window.descargarFotoComprimida = async function () {
    if (typeof productoActual === 'undefined' || !productoActual) return;
    var fotos = typeof obtenerFotosProducto === 'function' ? obtenerFotosProducto(productoActual) : [];
    var idx = typeof fotoActualIndex !== 'undefined' ? fotoActualIndex : 0;
    var url = fotos[idx] || fotos[0];
    if (!url) return;

    var calidad = 'whatsapp';
    if (window.Swal) {
      var pick = await Swal.fire({
        title: 'Elige la Calidad de Descarga',
        input: 'radio',
        inputOptions: {
          extrema: '🪫 Ahorro Extremo (~45 KB · 540px)',
          ultra: '⚡ Ultra Ligera (~85 KB · 720px)',
          whatsapp: '📱 WhatsApp Estándar (~180 KB · 1080px)',
          equilibrada: '⚖️ Alta Equilibrada (~350 KB · 1280px)',
          hd: '✨ Full HD (~700 KB · 1920px)',
          original: '🖼️ Original Sin Pérdida (100%)'
        },
        inputValue: 'whatsapp',
        confirmButtonText: 'Descargar',
        confirmButtonColor: '#d4af37',
        showCancelButton: true,
        cancelButtonText: 'Cancelar',
        background: '#151515',
        color: '#fff'
      });
      if (!pick.isConfirmed) return;
      calidad = pick.value || 'whatsapp';
    }

    try {
      toast('info', 'Optimizando foto (' + calidad + ')...');
      var blob = await window.obtenerFotoDesdeBoveda(url);
      var origKB = (blob.size / 1024).toFixed(0);
      var nombre = (productoActual.name || 'producto')
        .replace(/[^a-zA-Z0-9áéíóúñÁÉÍÓÚÑ\s_-]/g, '')
        .replace(/\s+/g, '_')
        .substring(0, 40);

      var outBlob = blob;
      var suffix = '_original.jpg';
      if (calidad !== 'original' && window.imageCompression) {
        var presets = {
          extrema: { maxSizeMB: 0.045, maxWidthOrHeight: 540, initialQuality: 0.55, suffix: '_extrema.jpg' },
          ultra: { maxSizeMB: 0.085, maxWidthOrHeight: 720, initialQuality: 0.65, suffix: '_ultraligera.jpg' },
          whatsapp: { maxSizeMB: 0.18, maxWidthOrHeight: 1080, initialQuality: 0.78, suffix: '_whatsapp.jpg' },
          equilibrada: { maxSizeMB: 0.35, maxWidthOrHeight: 1280, initialQuality: 0.85, suffix: '_equilibrada.jpg' },
          hd: { maxSizeMB: 0.7, maxWidthOrHeight: 1920, initialQuality: 0.92, suffix: '_FullHD.jpg' }
        };
        var p = presets[calidad] || presets.whatsapp;
        suffix = p.suffix;
        var file = new File([blob], nombre + '.jpg', { type: blob.type || 'image/jpeg' });
        outBlob = await window.imageCompression(file, {
          maxSizeMB: p.maxSizeMB,
          maxWidthOrHeight: p.maxWidthOrHeight,
          initialQuality: p.initialQuality,
          useWebWorker: false,
          fileType: 'image/jpeg'
        });
      }

      var newKB = (outBlob.size / 1024).toFixed(0);
      var ahorro = origKB > 0 ? Math.max(0, Math.round((1 - newKB / origKB) * 100)) : 0;
      if (window.saveAs) {
        saveAs(outBlob, nombre + suffix);
      }
      toast('success', origKB + ' KB → ' + newKB + ' KB (Ahorro ' + ahorro + '%)');
    } catch (err) {
      toast('error', 'Error comprimiendo: ' + err.message);
    }
  };

  // 14. REGISTRO DE SINCRONIZACIÓN SUAVE EN SEGUNDO PLANO (Periodic Background Sync)
  window.addEventListener('load', function () {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready.then(function (reg) {
        if ('periodicSync' in reg) {
          reg.periodicSync.register('pm-gentle-sync', {
            minInterval: 12 * 60 * 60 * 1000 // Cada 12h suavemente sin gastar batería
          }).catch(function () {});
        }
      }).catch(function () {});
    }
  });
  // 11. GESTOS TÁCTILES SWIPE EN FOTOS (Hammer.js 2.0.8)
  window.addEventListener('DOMContentLoaded', function () {
    var imgBox = document.getElementById('product-detail-img-container');
    if (imgBox && window.Hammer) {
      var mc = new Hammer(imgBox);
      mc.on('swipeleft', function () {
        if (typeof productoActual === 'undefined' || !productoActual) return;
        var fotos = obtenerFotosProducto(productoActual);
        if (fotos.length > 1 && typeof cambiarFotoDetalle === 'function') {
          var next = (fotoActualIndex + 1) % fotos.length;
          cambiarFotoDetalle(next, fotos);
        }
      });
      mc.on('swiperight', function () {
        if (typeof productoActual === 'undefined' || !productoActual) return;
        var fotos = obtenerFotosProducto(productoActual);
        if (fotos.length > 1 && typeof cambiarFotoDetalle === 'function') {
          var prev = (fotoActualIndex - 1 + fotos.length) % fotos.length;
          cambiarFotoDetalle(prev, fotos);
        }
      });
    }
  });
  // 12. BLOQUEO ANTI "VISTA DE ORDENADOR" (Escala 100% a pantalla completa en teléfonos aunque activen Vista de ordenador)
  function forzarVistaMovil() {
    var isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
    var w = window.innerWidth || document.documentElement.clientWidth || 430;
    if (isTouch && w > 500) {
      // Chrome "Vista de ordenador" fuerza 980px: escalamos 430px -> w para que llene el 100% del teléfono igual que la vista normal
      var factor = (w / 430);
      document.documentElement.style.zoom = factor.toFixed(4);
    } else {
      document.documentElement.style.zoom = '1';
    }
  }
  forzarVistaMovil();
  window.addEventListener('resize', forzarVistaMovil);
  window.addEventListener('orientationchange', forzarVistaMovil);
  // 13. ACTUALIZADOR INTELIGENTE DE LA APP PRINCIPAL (Solo renueva código, NUNCA borra fotos ni datos)
  window.actualizarAppPrincipal = async function () {
    toast('info', 'Actualizando app principal...');
    try {
      // 1. Limpiar SOLO cachés de código (app-shell), conservando fotos permanentes y Dexie.js
      if ('caches' in window) {
        var keys = await caches.keys();
        await Promise.all(
          keys.map(function (k) {
            if (k !== 'pm-fotos-offline-permanent' && k !== 'pm-fotos-offline-v5') {
              return caches.delete(k);
            }
          })
        );
      }
      // 2. Forzar actualización del Service Worker principal
      if ('serviceWorker' in navigator) {
        var regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map(function (r) { return r.update(); }));
      }
      // 3. Recargar la página principal sin caché HTTP
      var url = new URL(window.location.href);
      url.searchParams.set('v', Date.now());
      window.location.replace(url.toString());
    } catch (err) {
      window.location.reload();
    }
  };
  // 15. MIS DATOS DEL GESTOR EN LA PANTALLA PRINCIPAL (Sincronizado 100% con Vales K&A vía localStorage)
  function actualizarEtiquetaGestor() {
    var el = document.getElementById('main-gestor-nombre');
    if (el) {
      el.textContent = localStorage.getItem('gestor_nombre') || 'No configurado';
    }
  }
  window.addEventListener('DOMContentLoaded', actualizarEtiquetaGestor);
  window.addEventListener('storage', actualizarEtiquetaGestor);

  window.abrirMisDatosPrincipal = async function () {
    if (!window.Swal) return;
    var nombre = localStorage.getItem('gestor_nombre') || '';
    var ci = localStorage.getItem('gestor_ci') || '';
    var tel = localStorage.getItem('gestor_tel') || '';
    var notas = localStorage.getItem('gestor_notas_tarifas') || '';

    var res = await Swal.fire({
      title: '⚙️ Mis Datos de Gestor',
      html:
        '<div style="text-align:left;display:flex;flex-direction:column;gap:10px;margin-top:6px;">' +
        '<div><label style="display:block;font-size:0.78rem;color:#d4af37;margin-bottom:4px;font-weight:700;">Nombre completo</label>' +
        '<input id="md-nombre" type="text" style="display:block;width:100%;height:38px;padding:8px 10px;border-radius:8px;font-size:0.88rem;background:#1f1f1f;color:#fff;border:1px solid #444;box-sizing:border-box;" value="' + nombre.replace(/"/g, '&quot;') + '" placeholder="Tu nombre"></div>' +
        '<div><label style="display:block;font-size:0.78rem;color:#d4af37;margin-bottom:4px;font-weight:700;">Carnet de Identidad</label>' +
        '<input id="md-ci" type="text" style="display:block;width:100%;height:38px;padding:8px 10px;border-radius:8px;font-size:0.88rem;background:#1f1f1f;color:#fff;border:1px solid #444;box-sizing:border-box;" value="' + ci.replace(/"/g, '&quot;') + '" placeholder="CI"></div>' +
        '<div><label style="display:block;font-size:0.78rem;color:#d4af37;margin-bottom:4px;font-weight:700;">Teléfono</label>' +
        '<input id="md-tel" type="tel" style="display:block;width:100%;height:38px;padding:8px 10px;border-radius:8px;font-size:0.88rem;background:#1f1f1f;color:#fff;border:1px solid #444;box-sizing:border-box;" value="' + tel.replace(/"/g, '&quot;') + '" placeholder="Teléfono"></div>' +
        '<div><label style="display:block;font-size:0.78rem;color:#d4af37;margin-bottom:4px;font-weight:700;">Tarifas y Notas</label>' +
        '<textarea id="md-notas" style="display:block;width:100%;min-height:76px;padding:8px 10px;border-radius:8px;background:#1f1f1f;color:#fff;border:1px solid #444;font-size:0.85rem;box-sizing:border-box;resize:vertical;" placeholder="Tarifas de mensajería o notas...">' + notas.replace(/</g, '&lt;') + '</textarea></div>' +
        '</div>',
      confirmButtonText: '💾 Guardar Datos',
      confirmButtonColor: '#d4af37',
      showCancelButton: true,
      cancelButtonText: 'Cancelar',
      background: '#151515',
      color: '#fff',
      preConfirm: function () {
        return {
          nombre: document.getElementById('md-nombre').value.trim(),
          ci: document.getElementById('md-ci').value.trim(),
          tel: document.getElementById('md-tel').value.trim(),
          notas: document.getElementById('md-notas').value.trim()
        };
      }
    });

    if (res.isConfirmed && res.value) {
      localStorage.setItem('gestor_nombre', res.value.nombre);
      localStorage.setItem('gestor_ci', res.value.ci);
      localStorage.setItem('gestor_tel', res.value.tel);
      localStorage.setItem('gestor_notas_tarifas', res.value.notas);
      if (window.sessionStorage) {
        sessionStorage.setItem('gestor_notas_tarifas_backup', res.value.notas);
      }
      actualizarEtiquetaGestor();
      toast('success', 'Datos guardados (sincronizados con Vales K&A)');
    }
  };
  // 16. TARIFAS OFICIALES DE MENSAJERÍA EN VIVO (Cargadas desde config-web.json editable en localhost)
  window.addEventListener('DOMContentLoaded', function () {
    var body = document.getElementById('mensajeria-body');
    if (!body) return;
    fetch('./config-web.json')
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (cfg) {
        if (!cfg || !Array.isArray(cfg.mensajeria) || !cfg.mensajeria.length) return;
        var wrap = document.createElement('div');
        wrap.id = 'tarifas-oficiales-box';
        wrap.style.cssText = 'margin-top:14px;border-top:1px solid #333;padding-top:10px;';
        var rows = cfg.mensajeria.map(function (m) {
          return '<div class="tarifa-row" data-zona="' + (m.municipio || '').toLowerCase() + '" style="display:flex;justify-content:space-between;gap:8px;padding:6px 8px;border-bottom:1px solid #222;font-size:0.8rem;">' +
            '<span style="color:#eee;">• ' + (m.municipio || '') + '</span>' +
            '<strong style="color:#d4af37;white-space:nowrap;">💰 ' + (m.precio || '') + '</strong>' +
            '</div>';
        }).join('');
        wrap.innerHTML =
          '<h4 style="color:#d4af37;font-size:0.88rem;margin-bottom:8px;">🚚 Tarifas Oficiales de Mensajería (' + cfg.mensajeria.length + ' zonas)</h4>' +
          '<input id="filtro-tarifas-input" type="text" placeholder="🔍 Filtrar zona o municipio..." style="width:100%;padding:7px 10px;border-radius:8px;border:1px solid #444;background:#111;color:#fff;font-size:0.82rem;margin-bottom:8px;">' +
          '<div id="lista-tarifas-oficiales" style="max-height:220px;overflow-y:auto;background:#111;border:1px solid #2a2a2a;border-radius:8px;">' + rows + '</div>';
        body.appendChild(wrap);

        var fInput = document.getElementById('filtro-tarifas-input');
        if (fInput) {
          fInput.addEventListener('input', function () {
            var q = fInput.value.trim().toLowerCase();
            wrap.querySelectorAll('.tarifa-row').forEach(function (el) {
              el.style.display = (!q || el.getAttribute('data-zona').indexOf(q) !== -1) ? 'flex' : 'none';
            });
          });
        }
      })
      .catch(function () {});
  });
  // 17. MOTOR GEOESPACIAL HIPER-CERTERO LA HABANA (Leaflet 1.9.4 + Turf.js 7.1 + Nominatim + Fuse.js)
  var habanaMap = null;
  var habanaMarker = null;
  var tarifasFuse = null;
  var tarifasList = [];
  var LA_PALMA_COORDS = [-82.3661, 23.0638]; // [lng, lat] Base La Palma, Arroyo Naranjo

  function buscarTarifaZona(texto) {
    if (!texto || !tarifasFuse) return null;
    var res = tarifasFuse.search(texto);
    return res && res.length ? res[0].item : null;
  }

  function inicializarMapaHabana() {
    var mapEl = document.getElementById('habana-geo-map');
    if (!mapEl || !window.L) return;
    if (habanaMap) {
      setTimeout(function () { habanaMap.invalidateSize(); }, 200);
      return;
    }
    habanaMap = L.map('habana-geo-map', {
      center: [23.1136, -82.3666],
      zoom: 12,
      maxBounds: [[22.88, -82.58], [23.24, -82.08]]
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap'
    }).addTo(habanaMap);

    // Marcador base en La Palma
    L.circleMarker([23.0638, -82.3661], {
      radius: 7, color: '#d4af37', fillColor: '#d4af37', fillOpacity: 0.9
    }).addTo(habanaMap).bindPopup('🏪 Base Tienda K&A (La Palma)');

    // Tocar cualquier punto del mapa para localizar con precisión
    habanaMap.on('click', async function (e) {
      var lat = e.latlng.lat;
      var lng = e.latlng.lng;
      mostrarPinGeo(lat, lng, 'Punto seleccionado en el mapa');
      try {
        var r = await fetch('https://nominatim.openstreetmap.org/reverse?format=json&lat=' + lat + '&lon=' + lng + '&zoom=16&addressdetails=1');
        var d = await r.json();
        if (d && d.display_name) {
          var zona = (d.address && (d.address.suburb || d.address.city_district || d.address.town || d.address.neighbourhood)) || d.display_name;
          mostrarPinGeo(lat, lng, d.display_name, zona);
        }
      } catch (err) {}
    });
  }

  function mostrarPinGeo(lat, lng, label, zonaDetectada) {
    if (habanaMap && window.L) {
      if (habanaMarker) habanaMap.removeLayer(habanaMarker);
      habanaMarker = L.marker([lat, lng]).addTo(habanaMap).bindPopup(label).openPopup();
      habanaMap.setView([lat, lng], 15);
    }
    var kmTxt = '';
    if (window.turf && turf.distance) {
      var km = turf.distance(LA_PALMA_COORDS, [lng, lat], { units: 'kilometers' });
      kmTxt = km.toFixed(1) + ' km desde La Palma';
    }
    var rumbo = '';
    if (window.geolib && typeof geolib.getCompassDirection === 'function') {
      try {
        rumbo = geolib.getCompassDirection({ latitude: 23.0638, longitude: -82.3661 }, { latitude: lat, longitude: lng });
      } catch (e) {}
    }
    var plusCode = '';
    if (window.OpenLocationCode && typeof OpenLocationCode.encode === 'function') {
      try { plusCode = OpenLocationCode.encode(lat, lng, 10); } catch (e) {}
    }
    var tarifa = buscarTarifaZona(zonaDetectada || label);
    var box = document.getElementById('geo-precision-result');
    if (box) {
      box.style.display = 'block';
      box.innerHTML =
        '<div style="color:#d4af37;font-weight:800;margin-bottom:4px;">📍 Localización Exacta (La Habana)</div>' +
        '<div style="color:#eee;font-size:0.8rem;margin-bottom:4px;">' + label + '</div>' +
        (kmTxt ? '<div style="color:#4CAF50;font-size:0.8rem;font-weight:700;">📏 ' + kmTxt + (rumbo ? ' · 🧭 Rumbo ' + rumbo : '') + '</div>' : '') +
        (plusCode ? '<div style="color:#90caf9;font-size:0.78rem;font-weight:700;margin-top:2px;">🎯 Plus Code (GPS): ' + plusCode + '</div>' : '') +
        (tarifa ? '<div style="color:#d4af37;font-size:0.84rem;font-weight:800;margin-top:4px;">💰 Tarifa sugerida (' + tarifa.municipio + '): ' + tarifa.precio + '</div>' : '') +
        '<a href="https://www.google.com/maps?q=' + lat + ',' + lng + '" target="_blank" style="display:inline-block;margin-top:6px;color:#64b5f6;font-size:0.78rem;text-decoration:underline;">Abrir en Google Maps ↗</a>';
    }
  }

  window.buscarDireccionGeoPro = async function () {
    var input = document.getElementById('direccion-input');
    var q = input ? input.value.trim() : '';
    if (q.length < 3) return;
    inicializarMapaHabana();
    if (!navigator.onLine) {
      var tOff = await window.buscarZonaOrama(q);
      if (tOff) {
        var box = document.getElementById('geo-precision-result');
        if (box) {
          box.style.display = 'block';
          box.innerHTML = '<div style="color:#ffaa00;font-weight:700;">📡 Modo Offline (Orama) · Zona: ' + tOff.municipio + ' → 💰 ' + tOff.precio + '</div>';
        }
      }
      return;
    }
    try {
      // Motor 1: OpenStreetMap Nominatim acotado a La Habana
      var url = 'https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=1&countrycodes=cu&viewbox=-82.55,23.22,-82.10,22.90&bounded=1&q=' + encodeURIComponent(q + ', La Habana, Cuba');
      var res = await fetch(url);
      var arr = await res.json();
      if (arr && arr.length) {
        var hit = arr[0];
        var zona = (hit.address && (hit.address.suburb || hit.address.city_district || hit.address.neighbourhood || hit.address.town)) || q;
        mostrarPinGeo(parseFloat(hit.lat), parseFloat(hit.lon), hit.display_name, zona);
        return;
      }
      // Motor 2 (Respaldo difuso): Photon by Komoot sesgado a La Habana
      var pUrl = 'https://photon.komoot.io/api/?limit=1&lat=23.1136&lon=-82.3666&q=' + encodeURIComponent(q + ' La Habana');
      var pRes = await fetch(pUrl);
      var pData = await pRes.json();
      if (pData && pData.features && pData.features.length) {
        var feat = pData.features[0];
        var coords = feat.geometry.coordinates; // [lng, lat]
        var props = feat.properties || {};
        var lbl = [props.name, props.street, props.district, props.city].filter(Boolean).join(', ') || q;
        mostrarPinGeo(coords[1], coords[0], lbl, props.district || props.locality || q);
      }
    } catch (e) {}
  };

  window.addEventListener('DOMContentLoaded', function () {
    var body = document.getElementById('mensajeria-body');
    if (body) {
      var geoContainer = document.createElement('div');
      geoContainer.style.cssText = 'margin-top:10px;';
      geoContainer.innerHTML =
        '<button type="button" onclick="buscarDireccionGeoPro()" style="width:100%;padding:8px 10px;border-radius:8px;border:none;background:linear-gradient(135deg,#d4af37,#b8921b);color:#000;font-weight:800;font-size:0.82rem;cursor:pointer;margin-bottom:8px;">' +
        '🛰️ Localizar Exacto en Mapa de La Habana (Leaflet + Turf.js)</button>' +
        '<div id="geo-precision-result" style="display:none;padding:8px 10px;border-radius:8px;background:#141414;border:1px solid #d4af37;margin-bottom:8px;"></div>' +
        '<div id="habana-geo-map" style="width:100%;height:200px;border-radius:10px;border:1px solid #333;overflow:hidden;z-index:1;"></div>';
      var resDir = document.getElementById('resultado-direccion');
      if (resDir && resDir.parentNode) {
        resDir.parentNode.insertBefore(geoContainer, resDir.nextSibling);
      } else {
        body.appendChild(geoContainer);
      }
    }

    fetch('./config-web.json')
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (cfg) {
        if (cfg && Array.isArray(cfg.mensajeria) && window.Fuse) {
          tarifasList = cfg.mensajeria;
          tarifasFuse = new Fuse(tarifasList, { keys: ['municipio'], threshold: 0.4 });
        }
      })
      .catch(function () {});

    // Inicializar mapa al abrir el panel de mensajería
    var origToggle = window.toggleMensajeria;
    if (typeof origToggle === 'function') {
      window.toggleMensajeria = function () {
        origToggle();
        setTimeout(inicializarMapaHabana, 250);
      };
    }
  });
  // 18. MOTOR ALGORÍTMICO ORAMA (BM25 + Tolerancia a errores tipográficos 100% Offline)
  var oramaProductosDB = null;
  var oramaZonasDB = null;

  async function inicializarOramaMotor() {
    if (!window.OramaEngine) return;
    try {
      // Índice Orama para Productos
      if (typeof productosData !== 'undefined' && productosData) {
        var docs = [];
        ['electrodomesticos', 'combos'].forEach(function (cat) {
          if (Array.isArray(productosData[cat])) {
            productosData[cat].forEach(function (p) {
              docs.push({
                id: String(p.id),
                name: String(p.name || ''),
                price: String(p.description || ''),
                desc: String(p.descripcion_larga || ''),
                specs: Array.isArray(p.caracteristicas) ? p.caracteristicas.join(' ') : '',
                category: cat
              });
            });
          }
        });
        if (docs.length) {
          oramaProductosDB = await window.OramaEngine.create({
            schema: { id: 'string', name: 'string', price: 'string', desc: 'string', specs: 'string', category: 'string' }
          });
          await window.OramaEngine.insertMultiple(oramaProductosDB, docs);
        }
      }

      // Índice Orama para las 68 Zonas y Tarifas de La Habana
      if (Array.isArray(tarifasList) && tarifasList.length) {
        oramaZonasDB = await window.OramaEngine.create({
          schema: { municipio: 'string', precio: 'string' }
        });
        await window.OramaEngine.insertMultiple(oramaZonasDB, tarifasList.map(function (t) {
          return { municipio: String(t.municipio || ''), precio: String(t.precio || '') };
        }));
      }
    } catch (e) {
      console.warn('Orama init:', e);
    }
  }

  window.addEventListener('orama-ready', inicializarOramaMotor);
  window.addEventListener('load', function () { setTimeout(inicializarOramaMotor, 800); });

  // Mejorar búsqueda de productos con Orama BM25 (fallback a Fuse.js)
  var prevFiltrar = window.filtrarProductos;
  window.filtrarProductos = async function () {
    var input = document.getElementById('buscar-producto');
    var q = input ? input.value.trim() : '';
    if (!q || !oramaProductosDB || !window.OramaEngine) {
      if (typeof prevFiltrar === 'function') prevFiltrar();
      return;
    }
    try {
      var res = await window.OramaEngine.search(oramaProductosDB, {
        term: q,
        tolerance: 2,
        limit: 100
      });
      var ids = new Set((res.hits || []).map(function (h) { return String(h.document.id); }));
      document.querySelectorAll('.producto').forEach(function (card) {
        card.style.display = ids.has(String(card.getAttribute('data-id'))) ? '' : 'none';
      });
    } catch (e) {
      if (typeof prevFiltrar === 'function') prevFiltrar();
    }
  };

  // Búsqueda algorítmica Orama para zonas de La Habana
  window.buscarZonaOrama = async function (texto) {
    if (!texto || !oramaZonasDB || !window.OramaEngine) return buscarTarifaZona(texto);
    try {
      var r = await window.OramaEngine.search(oramaZonasDB, { term: texto, tolerance: 2, limit: 1 });
      if (r && r.hits && r.hits.length) return r.hits[0].document;
    } catch (e) {}
    return buscarTarifaZona(texto);
  };
})();
