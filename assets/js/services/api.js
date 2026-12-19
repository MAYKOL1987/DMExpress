/** API de DMExpress: productos y categorías publicados en IIS. */
const API_BASE_URL = 'https://10446394229sanchezapi.spk.com.pe/';
const CATEGORY_LIST_ENDPOINT = 'api/Category/ListaTotalItem';
const PRODUCTS_LIST_ENDPOINT = 'api/Product/store-estab-tipoex';
const PRODUCT_IMAGES_ENDPOINT = 'api/ProductImage/ImagesSelProduct';
const STORE_CONTEXT = Object.freeze({
  idEmpresa: '10446394229',
  idEstablecimiento: 1,
  tipoExistencia: '01',
});
// Enum detalleitems.TypeConsut de Helios. All_Product se serializa como 24
// y el backend lo convierte al estado SQL "MPRODUCTO".
const PRODUCT_QUERY_TYPE = 24;
const CATEGORY_LIST_REQUEST = Object.freeze({
  idEmpresa: STORE_CONTEXT.idEmpresa,
  idEstablecimiento: STORE_CONTEXT.idEstablecimiento,
});
// Replica el filtro que usa EcommerceDM/DMExpressProductos en el servidor.
const PRODUCTS_PER_PAGE = 50;

function normalizeProduct(item, index = 0) {
  const id = item.codigodetalle ?? item.id ?? item._id ?? index;
  const generalPrice = Number(item.minPriceGeneral ?? item.MinPriceGeneral ?? 0);
  const variantPrice = Number(item.minPriceVariant ?? item.MinPriceVariant ?? 0);
  const minPrice = generalPrice > 0 ? generalPrice : variantPrice > 0 ? variantPrice : item.precioVenta ?? item.price ?? item.precio ?? 0;
  const category = item.CategoriesList ?? item.categoriesList ?? item.category ?? item.categoria ?? item.tipoExistencia ?? 'General';
  const image = normalizeProductImage(item.imgdef ?? item.image ?? item.imagen ?? '');
  return {
    id: String(id),
    name: item.descripcionItem ?? item.name ?? item.nombre ?? 'Producto sin nombre',
    brand: item.marcaRef ?? item.MarcaRef ?? item.brand ?? item.Brand ?? item.marca ?? item.Marca ?? '',
    category: Array.isArray(category) ? category[0] ?? 'General' : String(category).split(/[|,;]/)[0].trim(),
    price: Number(minPrice) || 0,
    oldPrice: item.oldPrice == null ? null : Number(item.oldPrice),
    image,
    images: normalizeProductImages(item, image),
    description: item.description ?? item.descripcion ?? item.descripcionItem ?? '',
    tag: item.tag ?? item.etiqueta ?? (item.IsFeatured ?? item.isFeatured ? 'Destacado' : ''),
    color: item.color ?? '',
    material: item.material ?? '',
    sizes: Array.isArray(item.sizes ?? item.tallas) ? (item.sizes ?? item.tallas) : [],
    stock: Number(item.stockUnits ?? item.StockUnits ?? item.Stock ?? item.stock ?? 0),
    variantCount: Number(item.countVariants ?? item.CountVariants ?? 0),
    code: String(item.codigoTributario ?? item.codigodetalle ?? ''),
    unit: item.UM ?? item.um ?? '',
    categoryIds: String(item.CategoriesListId ?? item.categoriesListId ?? item.categoryId ?? ''),
  };
}

function normalizeProductImage(image) {
  if (image && typeof image === 'object' && !Array.isArray(image)) {
    const directSource = image.url ?? image.Url ?? image.src ?? image.Src ?? image.href ?? image.Href ?? image.uri ?? image.Uri ?? image.imageUrl ?? image.ImageUrl ?? image.imagenUrl ?? image.ImagenUrl;
    if (typeof directSource === 'string' && directSource.trim()) return normalizeProductImage(directSource);

    const imageData = image.base64 ?? image.Base64 ?? image.data ?? image.Data ?? image.bytes ?? image.Bytes ?? image.image ?? image.Image ?? image.imagen ?? image.Imagen
      ?? Object.entries(image).find(([key, value]) => /image|img|imagen|foto|picture|photo|base64|bytes/i.test(key) && value != null)?.[1];
    if (imageData != null) return normalizeProductImage(imageData);
    return '';
  }

  if (typeof image === 'string') {
    const source = image.trim();
    if (!source) return '';
    // Las cadenas Base64 JPEG comienzan con /9j/, que de otro modo parece una ruta local.
    if (/^\/9j\//i.test(source)) return `data:image/jpeg;base64,${source}`;
    if (/^(?:data:image\/|https?:\/\/|\/\/|\.?\.\/)/i.test(source) || /^\/[^/]/.test(source)) return source;
    if (/(?:^|\/)[^/]+\.(?:avif|bmp|gif|jpe?g|png|svg|webp)(?:[?#].*)?$/i.test(source)) return source;
    const encoded = source.replace(/^data:[^,]*;base64,/i, '').replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
    if (encoded.length >= 16 && /^[A-Za-z0-9+/]+=*$/.test(encoded)) return `data:${inferImageMime(encoded)};base64,${encoded}`;
    return '';
  }

  if (Array.isArray(image) && image.length) {
    if (!image.every(byte => Number.isInteger(byte) && byte >= 0 && byte <= 255)) return '';
    const bytes = Uint8Array.from(image);
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
    }
    const base64 = btoa(binary);
    return `data:${inferImageMime(base64)};base64,${base64}`;
  }
  return '';
}

function inferImageMime(base64) {
  if (base64.startsWith('iVBORw0KGgo')) return 'image/png';
  if (base64.startsWith('/9j/')) return 'image/jpeg';
  if (base64.startsWith('R0lGOD')) return 'image/gif';
  if (base64.startsWith('UklGR')) return 'image/webp';
  return 'image/jpeg';
}

function normalizeProductImages(item, primaryImage) {
  const images = [];
  const imageKey = /image|img|imagen|foto|picture|photo|gallery|galeria|media/i;
  const addImage = value => {
    if (typeof value !== 'string') return;
    const source = value.trim();
    const isImageUrl = /^(?:data:image\/|https?:\/\/|\/\/|\.?\.\/|\/[^/])/i.test(source)
      || /(?:^|\/)[^/]+\.(?:avif|bmp|gif|jpe?g|png|svg|webp)(?:[?#].*)?$/i.test(source);
    const isImageBase64 = source.length >= 16 && /^[A-Za-z0-9+/_=\s-]+$/.test(source);
    if (!isImageUrl && !isImageBase64) return;
    const normalized = normalizeProductImage(source);
    if (normalized && !images.includes(normalized)) images.push(normalized);
  };
  const visit = (value, isImage = false, depth = 0) => {
    if (value == null || depth > 7) return;
    if (typeof value === 'string') {
      if (isImage) {
        const source = value.trim();
        if (source.startsWith('[') || source.startsWith('{')) {
          try { visit(JSON.parse(source), true, depth + 1); return; } catch { /* Puede ser una cadena y no una galería JSON. */ }
        }
        addImage(source);
      }
      return;
    }
    if (Array.isArray(value)) {
      if (value.length && value.every(byte => Number.isInteger(byte) && byte >= 0 && byte <= 255)) {
        const normalized = normalizeProductImage(value);
        if (normalized && !images.includes(normalized)) images.push(normalized);
        return;
      }
      value.forEach(entry => visit(entry, isImage, depth + 1));
      return;
    }
    if (typeof value === 'object') {
      Object.entries(value).forEach(([key, entry]) => visit(entry, isImage || imageKey.test(key), depth + 1));
    }
  };

  visit(item);
  if (primaryImage && !images.includes(primaryImage)) images.unshift(primaryImage);
  return images;
}

function getProductRows(payload) {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== 'object') return [];

  for (const key of ['data', 'Data', 'items', 'Items', 'results', 'Results', 'result', 'Result', 'products', 'Products', 'lista', 'Lista']) {
    if (Array.isArray(payload[key])) return payload[key];
  }
  return [];
}

function getProductImageRows(payload) {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== 'object') return [];

  for (const key of ['data', 'Data', 'items', 'Items', 'results', 'Results', 'result', 'Result', 'images', 'Images', 'productImages', 'ProductImages', 'lista', 'Lista']) {
    if (Array.isArray(payload[key])) return payload[key];
    if (payload[key] && typeof payload[key] === 'object') {
      const nested = getProductImageRows(payload[key]);
      if (nested.length) return nested;
    }
  }
  return [];
}

export async function fetchProductImages(codigodetalle, { signal } = {}) {
  try {
    const response = await fetch(new URL(PRODUCT_IMAGES_ENDPOINT, API_BASE_URL), {
      method: 'POST',
      signal,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ codigodetalle: Number(codigodetalle) || codigodetalle }),
    });
    if (!response.ok) throw new Error(`La API de imágenes respondió ${response.status}`);

    const rows = getProductImageRows(await response.json());
    return rows.flatMap(row => {
      if (typeof row === 'string' || Array.isArray(row)) {
        const image = normalizeProductImage(row);
        return image ? [image] : [];
      }
      return normalizeProductImages(row, '');
    });
  } catch (error) {
    console.error('No se pudieron cargar las imágenes del producto:', error);
    throw new Error('No pudimos leer las imágenes del producto. Revisa el endpoint ImagesSelProduct y su configuración CORS.', { cause: error });
  }
}

function getCategoryRows(payload) {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== 'object') return [];

  const listKeys = ['data', 'Data', 'items', 'Items', 'results', 'Results', 'result', 'Result', 'lista', 'Lista', 'listaTotalItem', 'ListaTotalItem', 'listTotalItem', 'ListTotalItem', 'categories', 'Categories', 'categorias', 'Categorias', 'categoria', 'Categoria'];
  for (const key of listKeys) {
    if (Array.isArray(payload[key])) return payload[key];
    if (payload[key] && typeof payload[key] === 'object') {
      const nested = getCategoryRows(payload[key]);
      if (nested.length) return nested;
    }
  }

  const categoryName = payload.categoryName ?? payload.CategoryName ?? payload.nombreCategoria ?? payload.NombreCategoria ?? payload.nombre ?? payload.Nombre ?? payload.descripcion ?? payload.Descripcion;
  return categoryName ? [payload] : [];
}

function normalizeCategory(item, index = 0) {
  return {
    id: String(item.idItem ?? item.IdItem ?? item.id ?? item.Id ?? item.categoryId ?? item.CategoryId ?? index),
    name: String(item.categoryName ?? item.CategoryName ?? item.nombreCategoria ?? item.NombreCategoria ?? item.descripcionCategoria ?? item.DescripcionCategoria ?? item.name ?? item.Name ?? item.nombre ?? item.Nombre ?? item.category ?? item.Category ?? item.categoria ?? item.Categoria ?? item.descripcion ?? item.Descripcion ?? ''),
    totalItems: Number(item.totalItems ?? item.TotalItems ?? item.totalItem ?? item.TotalItem ?? item.itemCount ?? item.ItemCount ?? item.cantidad ?? item.Cantidad ?? item.count ?? item.Count ?? 0),
  };
}

export async function fetchCategories({ signal } = {}) {
  const url = new URL(CATEGORY_LIST_ENDPOINT, API_BASE_URL);
  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      signal,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(CATEGORY_LIST_REQUEST),
    });
    if (!response.ok) throw new Error(`La API respondió ${response.status}`);
    const payload = await response.json();
    const categories = getCategoryRows(payload).map(normalizeCategory).filter((category) => category.name);
    if (!categories.length) throw new Error('La API respondió, pero no se reconoció la lista de categorías.');
    return categories;
  } catch (error) {
    console.error('No se pudieron cargar las categorías de DMExpress:', error);
    throw new Error('No pudimos leer las categorías de la API. Revisa CORS en IIS y el cuerpo esperado por ListaTotalItem.', { cause: error });
  }
}

export async function fetchProducts({ signal } = {}) {
  const fetchPage = async (page, totalRows = 0) => {
    const response = await fetch(new URL(PRODUCTS_LIST_ENDPOINT, API_BASE_URL), {
      method: 'POST',
      signal,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        Skip: (page - 1) * PRODUCTS_PER_PAGE,
        Limit: PRODUCTS_PER_PAGE,
        idEmpresa: STORE_CONTEXT.idEmpresa,
        idEstablecimiento: STORE_CONTEXT.idEstablecimiento,
        tipoExistencia: STORE_CONTEXT.tipoExistencia,
        ActivarConteo: page === 1,
        UltimoConteo: totalRows,
        QueryType: PRODUCT_QUERY_TYPE,
      }),
    });
    if (!response.ok) throw new Error(`La API de productos respondió ${response.status}`);
    return getProductRows(await response.json());
  };

  try {
    const firstPage = await fetchPage(1);
    const totalRows = Number(firstPage[0]?.TotalRows ?? firstPage[0]?.totalRows ?? firstPage.length);
    const pageCount = Math.ceil(totalRows / PRODUCTS_PER_PAGE);
    const remainingPages = [];
    for (let startPage = 2; startPage <= pageCount; startPage += 4) {
      const pages = Array.from(
        { length: Math.min(4, pageCount - startPage + 1) },
        (_, index) => fetchPage(startPage + index, totalRows),
      );
      remainingPages.push(...await Promise.all(pages));
    }
    const products = [firstPage, ...remainingPages].flat().map(normalizeProduct);
    if (!products.length) {
      throw new Error('La API respondió correctamente, pero no encontró productos para esta empresa, establecimiento y tipo de existencia.');
    }
    return products;
  } catch (error) {
    console.error('No se pudieron cargar los productos de DMExpress:', error);
    if (error instanceof Error && error.message.startsWith('La API respondió correctamente')) throw error;
    throw new Error('No pudimos leer el catálogo de productos. Revisa la respuesta de store-estab-tipoex y CORS en IIS.', { cause: error });
  }
}

export async function fetchProductById(id, options) {
  const products = await fetchProducts(options);
  return products.find((product) => product.id === String(id)) ?? null;
}

export { API_BASE_URL };
