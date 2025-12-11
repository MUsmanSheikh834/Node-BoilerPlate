const { publishToRabbit, publishToKafka } = require('../config/queue.config');
const { logger } = require('../utils/logger');

const create{{EntityName}}Service = ({ {{entityName}}Repository }) => {
  return {
    async create{{EntityName}}({{entityName}}Data) {
      try {
        const {{entityName}} = await {{entityName}}Repository.create({{entityName}}Data);
        await publishToRabbit('events', '{{entityName}}.created', {
          {{entityName}}Id: {{entityName}}.id,
          timestamp: new Date()
        });

        await publishToKafka('{{entityName}}-events', {
          type: '{{ENTITY_NAME}}_CREATED',
          data: { {{entityName}}Id: {{entityName}}.id },
          timestamp: new Date()
        });

        logger.info(`{{EntityName}} created successfully: ${{{entityName}}.id}`);
        return {{entityName}};

      } catch (error) {
        logger.error('Error creating {{entityName}}:', error);
        throw error;
      }
    },
    async get{{EntityName}}ById({{entityName}}Id) {
      const {{entityName}} = await {{entityName}}Repository.findById({{entityName}}Id);
      if (!{{entityName}}) {
        throw new Error('{{EntityName}} not found');
      }
      return {{entityName}};
    },
    async getAll{{EntityName}}s(filters = {}, options = {}) {
      try {
        const { status, page = 1, limit = 20 } = filters;

        const conditions = {};
        if (status) conditions.status = status;

        const result = await {{entityName}}Repository.findAll(conditions, {
          page,
          limit,
          ...options
        });

        return {
          {{entityName}}s: result.rows,
          total: result.count,
          page,
          limit,
          totalPages: Math.ceil(result.count / limit)
        };

      } catch (error) {
        logger.error('Error fetching {{entityName}}s:', error);
        throw error;
      }
    },
    async update{{EntityName}}({{entityName}}Id, updateData) {
      try {
        // Validate {{entityName}} exists
        await this.get{{EntityName}}ById({{entityName}}Id);

        // Update {{entityName}}
        const {{entityName}} = await {{entityName}}Repository.update({{entityName}}Id, updateData);

        // Publish update event
        await publishToRabbit('events', '{{entityName}}.updated', {
          {{entityName}}Id: {{entityName}}.id,
          changes: Object.keys(updateData),
          timestamp: new Date()
        });

        logger.info(`{{EntityName}} updated successfully: ${{{entityName}}Id}`);
        return {{entityName}};

      } catch (error) {
        logger.error('Error updating {{entityName}}:', error);
        throw error;
      }
    },

    /**
     * Delete {{entityName}}
     * @param {string} {{entityName}}Id - {{EntityName}} ID
     * @returns {Promise<boolean>} Success status
     */
    async delete{{EntityName}}({{entityName}}Id) {
      try {
        // Validate {{entityName}} exists
        await this.get{{EntityName}}ById({{entityName}}Id);

        // Delete {{entityName}}
        await {{entityName}}Repository.softDelete({{entityName}}Id);

        // Publish delete event
        await publishToRabbit('events', '{{entityName}}.deleted', {
          {{entityName}}Id,
          timestamp: new Date()
        });

        logger.info(`{{EntityName}} deleted successfully: ${{{entityName}}Id}`);
        return true;

      } catch (error) {
        logger.error('Error deleting {{entityName}}:', error);
        throw error;
      }
    },

    /**
     * Search {{entityName}}s
     * @param {string} searchTerm - Search term
     * @param {object} options - Query options
     * @returns {Promise<Array>} Array of matching {{entityName}}s
     */
    async search{{EntityName}}s(searchTerm, options = {}) {
      try {
        return await {{entityName}}Repository.search(searchTerm, options);
      } catch (error) {
        logger.error('Error searching {{entityName}}s:', error);
        throw error;
      }
    },

    /**
     * Get {{entityName}} statistics
     * @returns {Promise<object>} Statistics object
     */
    async get{{EntityName}}Stats() {
      try {
        const [activeCount, inactiveCount] = await Promise.all([
          {{entityName}}Repository.countByStatus('active'),
          {{entityName}}Repository.countByStatus('inactive')
        ]);

        return {
          total: activeCount + inactiveCount,
          active: activeCount,
          inactive: inactiveCount
        };

      } catch (error) {
        logger.error('Error fetching {{entityName}} stats:', error);
        throw error;
      }
    }
  };
};

module.exports = create{{EntityName}}Service;
