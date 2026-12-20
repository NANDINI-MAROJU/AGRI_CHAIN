/* ==========================================================================
   AgriChain API client
   Small fetch wrapper that adds the JWT, normalises errors and keeps the
   signed-in session in localStorage. Loaded on every page.
   ========================================================================== */
(function () {
  'use strict';

  var API_BASE = '/api';
  var TOKEN_KEY = 'agrichain.token';
  var USER_KEY = 'agrichain.user';

  function getToken() {
    try {
      return localStorage.getItem(TOKEN_KEY) || '';
    } catch (error) {
      return '';
    }
  }

  function getUser() {
    try {
      var raw = localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (error) {
      return null;
    }
  }

  function setUser(user) {
    try {
      if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
      else localStorage.removeItem(USER_KEY);
    } catch (error) {
      /* storage can be unavailable in private mode */
    }
    return user;
  }

  function setSession(token, user) {
    try {
      if (token) localStorage.setItem(TOKEN_KEY, token);
    } catch (error) {
      /* ignore */
    }
    setUser(user);
  }

  function clearSession() {
    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    } catch (error) {
      /* ignore */
    }
  }

  function buildQuery(params) {
    if (!params) return '';
    var search = new URLSearchParams();
    Object.keys(params).forEach(function (key) {
      var value = params[key];
      if (value === undefined || value === null || value === '') return;
      if (Array.isArray(value)) {
        value.forEach(function (item) {
          if (item !== undefined && item !== null && item !== '') search.append(key, item);
        });
      } else {
        search.append(key, value);
      }
    });
    var query = search.toString();
    return query ? '?' + query : '';
  }

  function ApiError(message, status, code, details) {
    this.name = 'ApiError';
    this.message = message || 'Something went wrong';
    this.status = status || 0;
    this.code = code || 'REQUEST_FAILED';
    this.details = details || null;
  }
  ApiError.prototype = Object.create(Error.prototype);
  ApiError.prototype.constructor = ApiError;

  async function request(path, options) {
    options = options || {};
    var headers = Object.assign({ Accept: 'application/json' }, options.headers || {});
    var token = options.token !== undefined ? options.token : getToken();
    if (token) headers.Authorization = 'Bearer ' + token;

    var body = options.body;
    if (body !== undefined && body !== null && !(body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(body);
    }

    var response;
    try {
      response = await fetch(API_BASE + path, {
        method: options.method || (body !== undefined ? 'POST' : 'GET'),
        headers: headers,
        body: body,
        credentials: 'same-origin',
      });
    } catch (error) {
      throw new ApiError(
        'Cannot reach the server. Make sure the backend is running on port 3000.',
        0,
        'NETWORK_ERROR'
      );
    }

    if (options.raw) {
      if (!response.ok) {
        throw new ApiError('Request failed with status ' + response.status, response.status, 'RAW_ERROR');
      }
      return response;
    }

    var data = null;
    var text = await response.text();
    if (text) {
      try {
        data = JSON.parse(text);
      } catch (error) {
        data = null;
      }
    }

    if (!response.ok || (data && data.success === false)) {
      var message =
        (data && (data.message || data.error)) ||
        (response.status === 413 ? 'The request is too large' : 'Request failed');
      var apiError = new ApiError(message, response.status, data && data.code, data && data.details);
      if (response.status === 401 && !options.allowUnauthorized) {
        clearSession();
        var pathName = window.location.pathname;
        if (pathName !== '/login' && pathName !== '/register' && !pathName.startsWith('/track')) {
          var next = encodeURIComponent(pathName + window.location.search);
          window.location.href = '/login?next=' + next;
        }
      }
      throw apiError;
    }

    return data;
  }

  window.API = {
    base: API_BASE,
    request: request,
    get: function (path, params) {
      return request(path + buildQuery(params));
    },
    post: function (path, body, options) {
      return request(path, Object.assign({ method: 'POST', body: body }, options || {}));
    },
    put: function (path, body, options) {
      return request(path, Object.assign({ method: 'PUT', body: body }, options || {}));
    },
    patch: function (path, body, options) {
      return request(path, Object.assign({ method: 'PATCH', body: body }, options || {}));
    },
    del: function (path, options) {
      return request(path, Object.assign({ method: 'DELETE' }, options || {}));
    },
    getToken: getToken,
    getUser: getUser,
    setUser: setUser,
    setSession: setSession,
    clearSession: clearSession,
    buildQuery: buildQuery,
    ApiError: ApiError,
  };
})();
