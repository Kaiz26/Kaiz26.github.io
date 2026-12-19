/**
 * Dual-Mode API Adapter:
 * - Nếu có Express + SQLite backend chạy cùng origin (/api/health OK) => dùng REST API thật.
 * - Nếu mở trực tiếp qua file:// hoặc GitHub Pages => tự động chuyển sang LocalDbEngine (3NF + seed.sql).
 */
(function (root) {
  'use strict';

  class ApiClient {
    constructor() {
      this.mode = 'detecting'; // 'sqlite' | 'local'
      this.localEngine = new root.CommunityApp.LocalDbEngine();
      this.token = null;
    }

    async init() {
      if (window.location.protocol === 'file:') {
        this.mode = 'local';
        return this.mode;
      }

      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 1200);
        const res = await fetch('/api/health', { signal: controller.signal, credentials: 'same-origin' });
        clearTimeout(timer);
        if (res.ok) {
          const data = await res.json();
          if (data && data.ok && data.engine === 'sqlite') {
            this.mode = 'sqlite';
            return this.mode;
          }
        }
      } catch (_err) {
        // Fallback to local engine seamlessly
      }

      this.mode = 'local';
      return this.mode;
    }

    async request(method, url, body = null) {
      if (this.mode === 'local') {
        return this.localEngine.handle(method, url, body || {});
      }

      const headers = { 'Content-Type': 'application/json' };
      if (this.token) headers.Authorization = `Bearer ${this.token}`;

      const res = await fetch(url, {
        method,
        headers,
        credentials: 'same-origin',
        body: body !== null ? JSON.stringify(body) : undefined,
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = new Error(data.error || `Yêu cầu thất bại (${res.status})`);
        err.status = res.status;
        throw err;
      }
      if (data.token) this.token = data.token;
      return data;
    }

    get(url) {
      return this.request('GET', url);
    }
    post(url, body = {}) {
      return this.request('POST', url, body);
    }
    patch(url, body = {}) {
      return this.request('PATCH', url, body);
    }
    put(url, body = {}) {
      return this.request('PUT', url, body);
    }
    delete(url) {
      return this.request('DELETE', url);
    }

    resetLocalDemo() {
      if (this.mode === 'local') {
        return this.localEngine.resetSeed();
      }
      return null;
    }
  }

  root.CommunityApp = root.CommunityApp || {};
  root.CommunityApp.ApiClient = ApiClient;
})(window);
