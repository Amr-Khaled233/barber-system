import { useState, useEffect, useCallback, useRef } from 'react';
import { api, errorMessage } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';

/**
 * Fetch-on-mount helper that automatically refetches whenever the active
 * branch changes — that's the single most common cause of stale screens in a
 * multi-branch UI.
 */
export function useFetch(url, { params, enabled = true, deps = [] } = {}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState(null);
  const { activeBranchId } = useAuth();

  // Keep params out of the dependency array by value.
  const paramsRef = useRef(params);
  paramsRef.current = params;

  const load = useCallback(async () => {
    if (!enabled || !url) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const response = await api.get(url, { params: paramsRef.current });
      setData(response.data);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, enabled, activeBranchId, JSON.stringify(params), ...deps]);

  useEffect(() => {
    load();
  }, [load]);

  return { data, loading, error, reload: load, setData };
}

/** Imperative mutations with loading + error state attached. */
export function useMutation() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const mutate = useCallback(async (method, url, body, config) => {
    setLoading(true);
    setError(null);
    try {
      const response = await api[method](url, body, config);
      return response.data;
    } catch (err) {
      const message = errorMessage(err);
      setError(message);
      throw Object.assign(err, { friendlyMessage: message });
    } finally {
      setLoading(false);
    }
  }, []);

  return {
    loading,
    error,
    setError,
    post: (url, body, config) => mutate('post', url, body, config),
    put: (url, body, config) => mutate('put', url, body, config),
    patch: (url, body, config) => mutate('patch', url, body, config),
    del: (url, config) => mutate('delete', url, undefined, config),
  };
}
