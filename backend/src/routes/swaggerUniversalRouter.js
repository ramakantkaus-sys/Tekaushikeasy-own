const fs = require('fs');
const path = require('path');
const express = require('express');
const { query, queryOne } = require('../db/pool');
const { requireAuth } = require('../middleware/auth');

function loadSpecOperations() {
  const specs = [
    path.resolve(__dirname, '../../swagger/web_swagger.json'),
    path.resolve(__dirname, '../../swagger/mobile_swagger.json'),
    path.resolve(__dirname, '../../swagger/platform_swagger.json')
  ];

  const ops = [];
  const allSchemas = {};

  for (const sp of specs) {
    if (!fs.existsSync(sp)) continue;
    const json = JSON.parse(fs.readFileSync(sp, 'utf8'));
    Object.assign(allSchemas, json.components?.schemas || {});
    for (const [rawPath, methods] of Object.entries(json.paths || {})) {
      const paramNames = [];
      const regexStr = '^' + rawPath.replace(/\{([^}]+)\}/g, (_, p) => {
        paramNames.push(p);
        return '([^/]+)';
      }) + '$';
      const regex = new RegExp(regexStr, 'i');
      const segs = rawPath.split('/').filter(Boolean);
      for (const [method, op] of Object.entries(methods)) {
        if (!['get', 'post', 'put', 'patch', 'delete'].includes(method)) continue;
        ops.push({
          method: method.toUpperCase(),
          rawPath,
          regex,
          paramNames,
          segCount: segs.length,
          staticSegs: segs.filter(s => !s.startsWith('{')).length,
          tag: (op.tags && op.tags[0]) || segs[2] || 'Generic',
          summary: op.summary || '',
          resSchema: op.responses?.['200']?.content?.['application/json']?.schema || op.responses?.['201']?.content?.['application/json']?.schema || null
        });
      }
    }
  }
  // Prefer more static segments so literal paths beat {id} paths
  ops.sort((a, b) => b.staticSegs - a.staticSegs || b.segCount - a.segCount);
  return { ops, allSchemas };
}

function resolveSchema(schema, allSchemas, depth = 0) {
  if (!schema || depth > 4) return {};
  if (schema.$ref) {
    const name = schema.$ref.split('/').pop();
    return resolveSchema(allSchemas[name], allSchemas, depth + 1);
  }
  if (schema.allOf) {
    const merged = { type: 'object', properties: {} };
    for (const part of schema.allOf) {
      const r = resolveSchema(part, allSchemas, depth + 1);
      if (r.type && r.type !== 'object') merged.type = r.type;
      if (r.properties) Object.assign(merged.properties, r.properties);
    }
    return merged;
  }
  return schema;
}

function buildSwaggerUniversalRouter() {
  const router = express.Router();
  const { ops, allSchemas } = loadSpecOperations();
  console.log(`[SwaggerUniversalRouter] Loaded ${ops.length} OpenAPI operations across Web/Mobile/Platform specs.`);

  router.all('/api/*', requireAuth, async (req, res) => {
    const method = req.method.toUpperCase();
    const pathname = req.path;
    const match = ops.find(o => o.method === method && o.regex.test(pathname));

    // Only allow Staff / SuperAdmin to execute fallback writes or non-search mutations
    const isStaffOrAdmin = Boolean(req.auth?.IsSuperAdmin || Number(req.auth?.UserType) === 1);
    const isReadLike = method === 'GET' || (method === 'POST' && /\/(search|filter|list|summary)/i.test(pathname));
    if (!isReadLike && !isStaffOrAdmin) {
      return res.status(403).json({ message: 'Forbidden: Staff or Administrator access required for mutations' });
    }

    const entityType = match?.tag || pathname.split('/')[3] || 'GenericEntity';
    const resolvedSchema = resolveSchema(match?.resSchema, allSchemas);

    try {
      // Check if ID present in matched path params
      let idParam = null;
      if (match && match.paramNames.length > 0) {
        const m = pathname.match(match.regex);
        const idIdx = match.paramNames.findIndex(p => /id$/i.test(p) || p === 'id');
        if (m && idIdx !== -1) idParam = m[idIdx + 1];
      }

      const isSearch = /\/(search|filter|list|paged|query|report|summary|quick-search)/i.test(pathname) ||
        /summary$/i.test(pathname) ||
        (resolvedSchema?.properties && ('Items' in resolvedSchema.properties || 'items' in resolvedSchema.properties));
      const isStats = /\/(stats|count|summary|analytics|dashboard)/i.test(pathname);
      const isArrayExpected = resolvedSchema?.type === 'array';
      const isPagedExpected = Boolean(resolvedSchema?.properties && ('Items' in resolvedSchema.properties || 'items' in resolvedSchema.properties));

      if (method === 'GET') {
        if (idParam && /^[0-9a-f-]{36}$/i.test(idParam) && !isArrayExpected && !isPagedExpected) {
          const row = await queryOne(
            `SELECT * FROM generic_entities WHERE id = $1 AND entity_type = $2 AND campus_id = $3`,
            [idParam, entityType, req.auth.CampusId]
          );
          if (row) return res.json({ Id: row.id, CampusId: row.campus_id, ...row.data, CreatedOn: row.created_at });
          return res.json({ Id: idParam });
        }

        const rows = await query(
          `SELECT * FROM generic_entities WHERE entity_type = $1 AND campus_id = $2 ORDER BY created_at DESC LIMIT 100`,
          [entityType, req.auth.CampusId]
        );
        const mapped = rows.rows.map(r => ({ Id: r.id, CampusId: r.campus_id, ...r.data, CreatedOn: r.created_at }));

        if (resolvedSchema?.type === 'integer' || resolvedSchema?.type === 'number') {
          return res.json(mapped.length);
        }
        if (resolvedSchema?.type === 'boolean') {
          return res.json(true);
        }
        if (isArrayExpected || (!resolvedSchema?.properties && !isStats)) {
          return res.json(mapped);
        }
        if (resolvedSchema?.properties && 'Items' in resolvedSchema.properties) {
          return res.json({ Items: mapped, TotalRecords: mapped.length, PageNumber: 1, PageSize: 50, TotalPages: 1 });
        }
        // Build safe defaults matching declared Swagger properties
        const out = {};
        if (resolvedSchema?.properties) {
          for (const [k, prop] of Object.entries(resolvedSchema.properties)) {
            const p = resolveSchema(prop, allSchemas);
            if (p.type === 'array') out[k] = [];
            else if (p.type === 'integer' || p.type === 'number') out[k] = 0;
            else if (p.type === 'boolean') out[k] = false;
            else out[k] = null;
          }
        }
        return res.json(out);
      }

      if (method === 'POST') {
        if (isSearch || isArrayExpected) {
          const rows = await query(
            `SELECT * FROM generic_entities WHERE entity_type = $1 AND campus_id = $2 ORDER BY created_at DESC LIMIT 100`,
            [entityType, req.auth.CampusId]
          );
          const mapped = rows.rows.map(r => ({ Id: r.id, CampusId: r.campus_id, ...r.data, CreatedOn: r.created_at }));
          return res.json(isArrayExpected ? mapped : { Items: mapped, TotalRecords: mapped.length, PageNumber: 1, PageSize: 50, TotalPages: 1 });
        }
        const row = await queryOne(
          `INSERT INTO generic_entities (campus_id, entity_type, data) VALUES ($1, $2, $3::jsonb) RETURNING *`,
          [req.auth.CampusId, entityType, JSON.stringify(req.body || {})]
        );
        return res.json({ Id: row.id, CampusId: row.campus_id, ...row.data, success: true });
      }

      if (method === 'PUT' || method === 'PATCH') {
        const targetId = idParam || req.body?.Id || req.body?.id;
        if (targetId && /^[0-9a-f-]{36}$/i.test(targetId)) {
          const row = await queryOne(
            `UPDATE generic_entities SET data = data || $2::jsonb, updated_at = NOW() WHERE id = $1 AND campus_id = $3 RETURNING *`,
            [targetId, JSON.stringify(req.body || {}), req.auth.CampusId]
          );
          if (row) return res.json({ Id: row.id, ...row.data, success: true });
        }
        return res.json({ success: true, ...(req.body || {}) });
      }

      if (method === 'DELETE') {
        if (idParam && /^[0-9a-f-]{36}$/i.test(idParam)) {
          await query(`DELETE FROM generic_entities WHERE id = $1 AND campus_id = $2`, [idParam, req.auth.CampusId]);
        }
        return res.json({ success: true });
      }

      return res.json({ ok: true });
    } catch (err) {
      console.error(`[SwaggerRouter Error ${method} ${pathname}]`, err.message);
      return res.status(500).json({ message: err.message });
    }
  });

  return router;
}

module.exports = buildSwaggerUniversalRouter;
