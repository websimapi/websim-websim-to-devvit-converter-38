// WebSim API Integration
// Re-using the logic provided in the prompt, structured as an ES Module

const API_BASE = '/api/v1';

async function makeRequest(endpoint, options = {}) {
    const response = await fetch(`${API_BASE}${endpoint}`, {
        ...options,
        headers: {
            'Content-Type': 'application/json',
            ...options.headers
        }
    });
    
    if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`API Error ${response.status}: ${errorText}`);
    }
    
    return response.json();
}

export function getProjectById(projectId) {
    return makeRequest(`/projects/${projectId}`);
}

export function getProjectBySlug(username, slug) {
    return makeRequest(`/users/${username}/slugs/${slug}`);
}

export function getProjectRevisions(projectId, params = {}) {
    const query = new URLSearchParams(params).toString();
    return makeRequest(`/projects/${projectId}/revisions?${query}`);
}

export async function getAllProjectRevisions(projectId) {
    let allRevisions = [];
    let hasNextPage = true;
    let afterCursor = null;

    // Safety limit to prevent infinite loops on massive histories
    let pageCount = 0;
    const MAX_PAGES = 10;

    while (hasNextPage && pageCount < MAX_PAGES) {
        const params = { first: 50 };
        if (afterCursor) {
            params.after = afterCursor;
        }

        try {
            const response = await getProjectRevisions(projectId, params);
            if (response.revisions && response.revisions.data) {
                allRevisions = allRevisions.concat(response.revisions.data);
            }
            
            hasNextPage = response.revisions?.meta?.has_next_page || false;
            afterCursor = response.revisions?.meta?.end_cursor;
            
            if (!afterCursor) hasNextPage = false;
        } catch (e) {
            console.warn("Error fetching revision page", e);
            hasNextPage = false;
        }
        pageCount++;
    }

    return allRevisions;
}

export function getAssets(projectId, version) {
    return makeRequest(`/projects/${projectId}/revisions/${version}/assets`);
}

export async function getProjectHtml(projectId, version) {
    // 1. Try dedicated HTML endpoint
    try {
        // Remove Content-Type header to avoid 403 on some endpoints
        const response = await fetch(`${API_BASE}/projects/${projectId}/revisions/${version}/html`);
        
        if (response.ok) return await response.text();
        console.warn(`[API] HTML fetch failed (${response.status}). Attempting fallback via Revision Data.`);
    } catch (e) {
        console.warn("[API] HTML fetch error:", e);
    }

    // 2. Fallback: Fetch Revision Data (often contains 'html' or 'content' field)
    try {
        const response = await fetch(`${API_BASE}/projects/${projectId}/revisions/${version}`);
        if (response.ok) {
            const data = await response.json();
            const rev = data.revision || data; // Handle nested or flat return
            
            // Check common fields where HTML content might be stored
            if (rev.html) return rev.html;
            if (rev.content && typeof rev.content === 'string') return rev.content;
            if (rev.content && rev.content.html) return rev.content.html;
            // Extra fallback fields for various API versions
            if (rev.source) return rev.source;
            if (rev.code) return rev.code;
            if (rev.files && rev.files['index.html']) {
                 const f = rev.files['index.html'];
                 return typeof f === 'string' ? f : f.content;
            }
        }
    } catch (e) {
        console.warn("[API] Revision metadata fetch error:", e);
    }

    return null;
}

export function parseProjectIdentifier(input) {
    if (!input) return null;
    
    try {
        const url = new URL(input.startsWith('http') ? input : `https://${input}`);
        const pathname = url.pathname;

        const projectMatch = pathname.match(/^\/p\/([a-z0-9_-]{20})/);
        if (projectMatch) return { type: 'id', value: projectMatch[1] };

        const slugMatch = pathname.match(/^\/(@[^/]+)\/([^/]+)/);
        if (slugMatch) return { type: 'slug', username: slugMatch[1].substring(1), slug: slugMatch[2] };
        
        const cMatch = pathname.match(/^\/c\/([a-z0-9_-]{20})/);
        if (cMatch) return { type: 'id', value: cMatch[1] };

    } catch (e) { /* Not a URL */ }

    const atSlugMatch = input.match(/^@([^/]+)\/([^/]+)/);
    if (atSlugMatch) return { type: 'slug', username: atSlugMatch[1], slug: atSlugMatch[2] };

    const slugMatch = input.match(/^([a-zA-Z0-9_]{3,32})\/([a-zA-Z0-9-]{3,50})$/);
    if (slugMatch) return { type: 'slug', username: slugMatch[1], slug: slugMatch[2] };

    if (/^[a-z0-9_-]{20}$/.test(input)) return { type: 'id', value: input };

    throw new Error(`Invalid project identifier: "${input}".`);
}

export async function fetchProjectMetadata(identifier) {
    if (identifier.type === 'id') {
        return getProjectById(identifier.value);
    } else {
        return getProjectBySlug(identifier.username, identifier.slug);
    }
}

// Minimal 1x1 Transparent PNG
const EMPTY_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82
]);

// Minimal Silence WAV (44 bytes)
const EMPTY_WAV = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x41, 0x56, 0x45, 0x66, 0x6d, 0x74, 0x20,
  0x10, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x44, 0xac, 0x00, 0x00, 0x88, 0x58, 0x01, 0x00,
  0x02, 0x00, 0x10, 0x00, 0x64, 0x61, 0x74, 0x61, 0x00, 0x00, 0x00, 0x00
]);

// Helper: Process array in chunks to avoid rate limiting
async function mapLimit(items, limit, fn) {
    const results = [];
    const chunks = [];
    for (let i = 0; i < items.length; i += limit) {
        chunks.push(items.slice(i, i + limit));
    }
    for (const chunk of chunks) {
        const chunkResults = await Promise.all(chunk.map(fn));
        results.push(...chunkResults);
    }
    return results;
}

export async function processAssets(assetList) {
    const files = {};
    const encoder = new TextEncoder();

    if (!assetList || !Array.isArray(assetList)) {
        return files;
    }

    const processItem = async (asset) => {
        if (!asset.path) return;
        
        const path = asset.path.replace(/^(\.|\/)+/, ''); // Clean path
        if (path.endsWith('/')) return; // Skip explicitly marked directories

        // Check for content first
        if (typeof asset.content === 'string') {
            // FIX: If content is empty string, check if we have a URL to fetch (common for binary proxies)
            // Only return string content if it has data OR if there's no backup URL.
            if (asset.content.length > 0 || !asset.url) {
                files[path] = encoder.encode(asset.content);
                return;
            }
        }

        if (asset.content && typeof asset.content === 'object') {
            files[path] = encoder.encode(JSON.stringify(asset.content));
            return;
        }
        
        // Handle URL fetching
        // Note: We prioritize content over URL if both exist, but if content is null/undefined, we check URL
        if (asset.url) {
            try {
                // Handle relative URLs by resolving against current origin
                const fetchUrl = new URL(asset.url, window.location.origin).href;
                
                // Add delay jitter to prevent burst traffic
                await new Promise(r => setTimeout(r, Math.random() * 50));

                const res = await fetch(fetchUrl);
                if (!res.ok) throw new Error(`HTTP ${res.status}`);

                const blob = await res.arrayBuffer();
                
                // Validate content to avoid saving HTML error pages as binary assets
                if (/\.(mp3|wav|ogg|glb|gltf|png|jpg|jpeg|gif)$/i.test(path)) {
                    // 1. Content-Type Check
                    const contentType = res.headers.get('content-type');
                    if (contentType && (contentType.includes('text/html') || contentType.includes('application/json'))) {
                        throw new Error(`Received invalid content-type: ${contentType}`);
                    }

                    // 2. Sniff content for text/json signatures (AccessDenied, 404, etc)
                    if (blob.byteLength > 0) {
                        const header = new Uint8Array(blob.slice(0, 100));
                        const textHeader = new TextDecoder().decode(header).trim().toLowerCase();
                        
                        if (textHeader.startsWith('<!doctype') || 
                            textHeader.startsWith('<html') || 
                            textHeader.startsWith('{') || 
                            textHeader.includes('accessdenied') ||
                            textHeader.includes('nosuchkey') ||
                            textHeader.includes('cannot get') ||
                            textHeader.includes('404 not found')) {
                                throw new Error(`Content sniffer detected text/error signature`);
                        }
                    }
                    
                    if (blob.byteLength < 5) {
                        throw new Error('Asset too small to be valid.');
                    }
                }

                files[path] = new Uint8Array(blob);
            } catch (e) {
                console.warn(`[Asset Warning] Failed to load ${path} (from ${asset.url}):`, e.message);
                
                // Provide fallback assets to prevent runtime crashes
                if (/\.(mp3|wav|ogg)$/i.test(path)) {
                    files[path] = EMPTY_WAV;
                } else if (/\.(png|jpg|jpeg|gif)$/i.test(path)) {
                    files[path] = EMPTY_PNG;
                }
                // For code/text files, we do NOT set an empty file if fetch failed, 
                // so the generator might skip them or we can retry.
            }
            return;
        }

        // If we got here, check if it's an empty file explicitly (content: "")
        if (asset.content === '') {
            files[path] = new Uint8Array(0);
        }
    };

    // Limit concurrency to 5 requests at a time
    await mapLimit(assetList, 5, processItem);
    return files;
}

