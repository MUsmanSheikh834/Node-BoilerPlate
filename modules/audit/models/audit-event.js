const { DataTypes } = require('sequelize');

// Append-only audit trail. The migration (db/migrations/*-create-audit-events.js) creates this table, optionally as a
// monthly-partitioned parent (AUDIT_PARTITIONING). Primary key is (id, occurredAt) because a partitioned table's
// unique keys must include the partition column.
const defineAuditEventModel = (sequelize) => {
  const AuditEvent = sequelize.define('AuditEvent', {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    occurredAt: { type: DataTypes.DATE, primaryKey: true, allowNull: false, defaultValue: DataTypes.NOW },
    seq: { type: DataTypes.BIGINT, allowNull: true }, // position in the tenant's hash chain
    tenantId: { type: DataTypes.STRING(64), allowNull: true },
    actorId: { type: DataTypes.STRING(64), allowNull: true },
    actorRole: { type: DataTypes.STRING(64), allowNull: true },
    actorType: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'user', validate: { isIn: [['user', 'system', 'service']] } },
    action: { type: DataTypes.STRING(128), allowNull: false },
    resourceType: { type: DataTypes.STRING(64), allowNull: true },
    resourceId: { type: DataTypes.STRING(128), allowNull: true },
    outcome: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'success', validate: { isIn: [['success', 'failure', 'denied']] } },
    statusCode: { type: DataTypes.INTEGER, allowNull: true },
    requestId: { type: DataTypes.STRING(128), allowNull: true },
    ip: { type: DataTypes.STRING(64), allowNull: true },
    userAgent: { type: DataTypes.STRING(512), allowNull: true },
    method: { type: DataTypes.STRING(10), allowNull: true },
    route: { type: DataTypes.STRING(255), allowNull: true },
    before: { type: DataTypes.JSONB, allowNull: true },
    after: { type: DataTypes.JSONB, allowNull: true },
    changes: { type: DataTypes.JSONB, allowNull: true },
    metadata: { type: DataTypes.JSONB, allowNull: true },
    prevHash: { type: DataTypes.STRING(64), allowNull: true },
    hash: { type: DataTypes.STRING(64), allowNull: true }
  }, {
    tableName: 'audit_events',
    timestamps: false,
    indexes: [
      { name: 'audit_events_resource_idx', fields: ['resourceType', 'resourceId', 'occurredAt'] },
      { name: 'audit_events_actor_idx', fields: ['actorId', 'occurredAt'] },
      { name: 'audit_events_action_idx', fields: ['action', 'occurredAt'] },
      { name: 'audit_events_tenant_seq_idx', fields: ['tenantId', 'seq'] },
      { name: 'audit_events_occurred_idx', fields: ['occurredAt'] }
    ]
  });

  // DB_SYNC (dev/test) must not try to ALTER a partitioned parent that the migration created.
  const originalSync = AuditEvent.sync.bind(AuditEvent);
  AuditEvent.sync = async (options) => {
    const [rows] = await sequelize.query("SELECT c.relkind FROM pg_class c WHERE c.oid = to_regclass('public.audit_events')");
    if (rows[0]?.relkind === 'p') return AuditEvent;
    return originalSync(options);
  };

  return AuditEvent;
};

module.exports = defineAuditEventModel;
