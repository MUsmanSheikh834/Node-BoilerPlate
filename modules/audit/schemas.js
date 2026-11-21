const nullableString = { type: ['string', 'null'] };

const eventProps = {
  id: { type: 'string' },
  occurredAt: { type: 'string' },
  seq: { type: ['integer', 'null'] },
  tenantId: nullableString,
  actorId: nullableString,
  actorRole: nullableString,
  actorType: { type: 'string' },
  action: { type: 'string' },
  resourceType: nullableString,
  resourceId: nullableString,
  outcome: { type: 'string' },
  statusCode: { type: ['integer', 'null'] },
  requestId: nullableString,
  ip: nullableString,
  userAgent: nullableString,
  method: nullableString,
  route: nullableString,
  before: {},
  after: {},
  changes: {},
  metadata: {},
  prevHash: nullableString,
  hash: nullableString
};

const filterProps = {
  tenantId: { type: 'string', maxLength: 64 },
  actorId: { type: 'string', maxLength: 64 },
  resourceType: { type: 'string', maxLength: 64 },
  resourceId: { type: 'string', maxLength: 128 },
  action: { type: 'string', maxLength: 128 },
  outcome: { type: 'string', enum: ['success', 'failure', 'denied'] },
  from: { type: 'string', format: 'date-time' },
  to: { type: 'string', format: 'date-time' }
};

const schemas = {
  auditEventQuery: {
    $id: 'auditEventQuery',
    type: 'object',
    properties: {
      ...filterProps,
      limit: { type: 'integer', minimum: 1, maximum: 200, default: 50 },
      cursor: { type: 'string', maxLength: 300 }
    }
  },
  auditEventExportQuery: {
    $id: 'auditEventExportQuery',
    type: 'object',
    properties: { ...filterProps }
  },
  auditVerifyQuery: {
    $id: 'auditVerifyQuery',
    type: 'object',
    properties: {
      tenantId: { type: 'string', maxLength: 64 },
      fromSeq: { type: 'integer', minimum: 1, default: 1 },
      limit: { type: 'integer', minimum: 1, maximum: 50000, default: 5000 }
    }
  },
  auditEventResponse: {
    $id: 'auditEventResponse',
    type: 'object',
    properties: {
      success: { type: 'boolean' },
      data: { type: 'object', properties: eventProps, additionalProperties: true }
    }
  },
  auditEventListResponse: {
    $id: 'auditEventListResponse',
    type: 'object',
    properties: {
      success: { type: 'boolean' },
      data: { type: 'array', items: { type: 'object', properties: eventProps, additionalProperties: true } },
      pagination: {
        type: 'object',
        properties: { limit: { type: 'integer' }, hasMore: { type: 'boolean' }, nextCursor: nullableString }
      }
    }
  },
  auditVerifyResponse: {
    $id: 'auditVerifyResponse',
    type: 'object',
    properties: {
      success: { type: 'boolean' },
      data: {
        type: 'object',
        properties: {
          valid: { type: 'boolean' },
          checked: { type: 'integer' },
          brokenAt: nullableString,
          reason: { type: 'string' },
          tenantId: nullableString,
          fromSeq: { type: 'integer' },
          lastSeq: { type: ['integer', 'null'] }
        }
      }
    }
  }
};

module.exports = schemas;
