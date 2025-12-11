#!/usr/bin/env node

const fs = require("fs");
const path = require("path");
const readline = require("readline");
const { logger } = require("../src/utils/logger");
const LEVELS = {
  0: { name: "model", deps: [] },
  1: { name: "repository", deps: [0] },
  2: { name: "service", deps: [0, 1] },
  3: { name: "mediator", deps: [0, 1, 2] },
  4: { name: "controller", deps: [0, 1, 2, 3] },
  5: { name: "routes-and-schema", deps: [0, 1, 2, 3, 4] },
};
const FILE_PATHS = {
  model: "src/models/{entityName}.model.js",
  repository: "src/repositories/{entityName}.repository.js",
  service: "src/services/{entityName}.service.js",
  mediator: "src/mediators/{entityName}.mediator.js",
  controller: "src/edge/http/controllers/{entityName}.controller.js",
  routes: "src/edge/http/routes/{entityName}.routes.js",
  schema: "src/schemas/{entityName}.schema.js",
};

const TEMPLATE_PATHS = {
  model: "scripts/templates/model.template.js",
  repository: "scripts/templates/repository.template.js",
  service: "scripts/templates/service.template.js",
  mediator: "scripts/templates/mediator.template.js",
  controller: "scripts/templates/controller.template.js",
  routes: "scripts/templates/routes.template.js",
  schema: "scripts/templates/schema.template.js",
};

const utils = {
  toPascalCase(str) {
    return str
      .split(/[-_\s]/)
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join("");
  },

  toCamelCase(str) {
    const pascal = this.toPascalCase(str);
    return pascal.charAt(0).toLowerCase() + pascal.slice(1);
  },

  toSnakeCase(str) {
    return str
      .replace(/([A-Z])/g, "_$1")
      .toLowerCase()
      .replace(/^_/, "");
  },

  toPlural(str) {
    if (str.endsWith("y")) return str.slice(0, -1) + "ies";
    if (str.endsWith("s")) return str + "es";
    return str + "s";
  },

  toUpperSnakeCase(str) {
    return this.toSnakeCase(str).toUpperCase();
  },

  ensureDirectoryExists(filePath) {
    const dirname = path.dirname(filePath);
    if (!fs.existsSync(dirname)) {
      fs.mkdirSync(dirname, { recursive: true });
    }
  },

  fileExists(filePath) {
    return fs.existsSync(filePath);
  },

  readTemplate(templatePath) {
    const fullPath = path.join(process.cwd(), templatePath);
    if (!fs.existsSync(fullPath)) {
      throw new Error(`Template not found: ${templatePath}`);
    }
    return fs.readFileSync(fullPath, "utf-8");
  },

  writeFile(filePath, content) {
    const fullPath = path.join(process.cwd(), filePath);
    this.ensureDirectoryExists(fullPath);
    fs.writeFileSync(fullPath, content, "utf-8");
  },

  renderTemplate(template, data) {
    let rendered = template;
    Object.keys(data).forEach((key) => {
      const regex = new RegExp(`{{${key}}}`, "g");
      rendered = rendered.replace(regex, data[key]);
    });
    return rendered;
  },
};

class CodeGenerator {
  constructor(entityName, level, options = {}) {
    this.entityName = entityName;
    this.level = parseInt(level);
    this.options = options;
    this.baseDir = process.cwd();

    this.names = {
      EntityName: utils.toPascalCase(entityName),
      entityName: utils.toCamelCase(entityName),
      entity_name: utils.toSnakeCase(entityName),
      tableName: utils.toPlural(utils.toSnakeCase(entityName)),
      ENTITY_NAME: utils.toUpperSnakeCase(entityName),
    };

    this.generatedFiles = [];
    this.skippedFiles = [];
  }

  validate() {
    if (!this.entityName || this.entityName.trim() === "") {
      throw new Error("Entity name is required");
    }
    if (isNaN(this.level) || this.level < 0 || this.level > 5) {
      throw new Error("Level must be a number between 0 and 5");
    }

    Object.values(TEMPLATE_PATHS).forEach((templatePath) => {
      const fullPath = path.join(this.baseDir, templatePath);
      if (!fs.existsSync(fullPath)) {
        throw new Error(`Template not found: ${templatePath}`);
      }
    });
  }

  getLevelsToGenerate() {
    const levelsToGenerate = new Set();
    levelsToGenerate.add(this.level);

    const addDependencies = (level) => {
      const deps = LEVELS[level].deps || [];
      for (const dep of deps) {
        levelsToGenerate.add(dep);
        addDependencies(dep);
      }
    };

    addDependencies(this.level);
    return Array.from(levelsToGenerate).sort((a, b) => a - b);
  }

  generateFile(type, templatePath, outputPath) {
    logger.info(`Generating ${type}...`);

    const fullOutputPath = path.join(this.baseDir, outputPath);

    if (utils.fileExists(fullOutputPath) && !this.options.force) {
      logger.info(`Skipped (already exists): ${outputPath}`);
      this.skippedFiles.push(outputPath);
      return false;
    }

    const template = utils.readTemplate(templatePath);
    const content = utils.renderTemplate(template, this.names);
    utils.writeFile(outputPath, content);

    logger.info(`Created: ${outputPath}`);
    this.generatedFiles.push(outputPath);
    return true;
  }

  generateModel() {
    return this.generateFile(
      "Model",
      TEMPLATE_PATHS.model,
      FILE_PATHS.model.replace("{entityName}", this.names.EntityName)
    );
  }

  generateRepository() {
    return this.generateFile(
      "Repository",
      TEMPLATE_PATHS.repository,
      FILE_PATHS.repository.replace("{entityName}", this.names.EntityName)
    );
  }

  generateService() {
    return this.generateFile(
      "Service",
      TEMPLATE_PATHS.service,
      FILE_PATHS.service.replace("{entityName}", this.names.EntityName)
    );
  }

  generateMediator() {
    return this.generateFile(
      "Mediator",
      TEMPLATE_PATHS.mediator,
      FILE_PATHS.mediator.replace("{entityName}", this.names.EntityName)
    );
  }

  generateController() {
    return this.generateFile(
      "Controller",
      TEMPLATE_PATHS.controller,
      FILE_PATHS.controller.replace("{entityName}", this.names.EntityName)
    );
  }

  generateRoutesAndSchema() {
    const routesGenerated = this.generateFile(
      "Routes",
      TEMPLATE_PATHS.routes,
      FILE_PATHS.routes.replace("{entityName}", this.names.EntityName)
    );

    const schemaGenerated = this.generateFile(
      "Schema",
      TEMPLATE_PATHS.schema,
      FILE_PATHS.schema.replace("{entityName}", this.names.EntityName)
    );

    return routesGenerated || schemaGenerated;
  }

  generateLevel(level) {
    switch (level) {
      case 0:
        return this.generateModel();
      case 1:
        return this.generateRepository();
      case 2:
        return this.generateService();
      case 3:
        return this.generateMediator();
      case 4:
        return this.generateController();
      case 5:
        return this.generateRoutesAndSchema();
      default:
        logger.info(`Unknown level: ${level}`);
        return false;
    }
  }

  async generate() {
    logger.info("=== Code Generator for Boilerplate ===");

    try {
      this.validate();

      const levelsToGenerate = this.getLevelsToGenerate();

      logger.info(`Entity: ${this.names.EntityName} (${this.names.entityName})`);
      logger.info(
        `Target Level: ${this.level} (${LEVELS[this.level].name})`
      );
      logger.info(`Levels to generate: ${levelsToGenerate.join(", ")}`);
      logger.info("");

      for (const level of levelsToGenerate) {
        logger.info(`[Level ${level}: ${LEVELS[level].name}]`);
        this.generateLevel(level);
        logger.info("");
      }

      this.printSummary();
      this.printNextSteps();
    } catch (err) {
      logger.error(`Generation failed: ${err.message}`);
      process.exit(1);
    }
  }

  printSummary() {
    logger.info("=== Generation Complete ===");

    logger.info(`Generated ${this.generatedFiles.length} file(s)`);
    this.generatedFiles.forEach((file) => logger.info(`• ${file}`));

    if (this.skippedFiles.length > 0) {
      logger.info(
        `Skipped ${this.skippedFiles.length} file(s) (already exist)`
      );
      this.skippedFiles.forEach((file) => logger.info(`• ${file}`));
      logger.info("Use --force to overwrite existing files");
    }
  }

  printNextSteps() {
    logger.info("\nNext Steps:");
    logger.info("1. Review and customize the generated files");
    logger.info(
      `2. Add custom fields to: ${FILE_PATHS.model.replace(
        "{entityName}",
        this.names.EntityName
      )}`
    );
    logger.info(
      `3. Update schema validations in: ${FILE_PATHS.schema.replace(
        "{entityName}",
        this.names.EntityName
      )}`
    );
    logger.info("4. Register components in: src/di/loader.js");
    logger.info("5. Register routes in app.js or server.js");
    logger.info("6. Run database migrations if required\n");
  }
}

async function promptUser() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  const ask = (q) => new Promise((res) => rl.question(q, res));

  const entityName = await ask("Enter entity name: ");
  logger.info("Available levels:");
  logger.info(" 0 - Model only");
  logger.info(" 1 - Model + Repository");
  logger.info(" 2 - Model + Repository + Service");
  logger.info(" 3 - Model + Repository + Service + Mediator");
  logger.info(" 4 - Model + Repository + Service + Mediator + Controller");
  logger.info(
    " 5 - Full stack (Model + Repository + Service + Mediator + Controller + Routes + Schema)"
  );

  const level = await ask("Enter generation level (0-5): ");

  rl.close();
  return { entityName: entityName.trim(), level: level.trim() };
}

function parseArgs() {
  const args = process.argv.slice(2);

  const options = {
    force: false,
  };

  let entityName = null;
  let level = null;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--force" || arg === "-f") {
      options.force = true;
    } else if (!entityName) {
      entityName = arg;
    } else if (!level) {
      level = arg;
    }
  }

  return { entityName, level, options };
}

async function main() {
  try {
    const { entityName, level, options } = parseArgs();

    let finalEntityName = entityName;
    let finalLevel = level;

    if (!entityName || !level) {
      const input = await promptUser();
      finalEntityName = input.entityName;
      finalLevel = input.level;
    }

    const generator = new CodeGenerator(finalEntityName, finalLevel, options);
    await generator.generate();
  } catch (err) {
    logger.error(`Error: ${err.message}`);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = { CodeGenerator, utils, LEVELS };
