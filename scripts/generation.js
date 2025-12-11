#!/usr/bin/env node

const fs = require("fs");
const path = require("path");
const readline = require("readline");
const { logger } = require("../src/utils/logger");
const colors = {
  reset: "\x1b[0m",
  bright: "\x1b[1m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  red: "\x1b[31m",
  cyan: "\x1b[36m",
  blue: "\x1b[34m",
};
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
    if (str.endsWith("y")) {
      return str.slice(0, -1) + "ies";
    }
    if (str.endsWith("s")) {
      return str + "es";
    }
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
    rendered = rendered.replace(/{{#fields}}[\s\S]*?{{\/fields}}/g, "");
    rendered = rendered.replace(/{{#[^}]+}}[\s\S]*?{{\/[^}]+}}/g, "");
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
      deps.forEach((dep) => {
        levelsToGenerate.add(dep);
        addDependencies(dep);
      });
    };

    addDependencies(this.level);
    return Array.from(levelsToGenerate).sort((a, b) => a - b);
  }
  generateFile(type, templatePath, outputPath) {
    logger.info(`${colors.cyan}Generating ${type}...${colors.reset}`);
    const fullOutputPath = path.join(this.baseDir, outputPath);
    if (utils.fileExists(fullOutputPath) && !this.options.force) {
      logger.info(
        `${colors.yellow}⚠ Skipped (already exists): ${outputPath}${colors.reset}`
      );
      this.skippedFiles.push(outputPath);
      return false;
    }
    const template = utils.readTemplate(templatePath);
    const content = utils.renderTemplate(template, this.names);
    utils.writeFile(outputPath, content);

    logger.info(`${colors.green}✓ Created: ${outputPath}${colors.reset}`);
    this.generatedFiles.push(outputPath);
    return true;
  }
  generateModel() {
    const outputPath = FILE_PATHS.model.replace(
      "{entityName}",
      this.names.entityName
    );
    return this.generateFile("Model", TEMPLATE_PATHS.model, outputPath);
  }
  generateRepository() {
    const outputPath = FILE_PATHS.repository.replace(
      "{entityName}",
      this.names.entityName
    );
    return this.generateFile(
      "Repository",
      TEMPLATE_PATHS.repository,
      outputPath
    );
  }
  generateService() {
    const outputPath = FILE_PATHS.service.replace(
      "{entityName}",
      this.names.entityName
    );
    return this.generateFile("Service", TEMPLATE_PATHS.service, outputPath);
  }
  generateMediator() {
    const outputPath = FILE_PATHS.mediator.replace(
      "{entityName}",
      this.names.entityName
    );
    return this.generateFile("Mediator", TEMPLATE_PATHS.mediator, outputPath);
  }
  generateController() {
    const outputPath = FILE_PATHS.controller.replace(
      "{entityName}",
      this.names.entityName
    );
    return this.generateFile(
      "Controller",
      TEMPLATE_PATHS.controller,
      outputPath
    );
  }
  generateRoutesAndSchema() {
    const routesPath = FILE_PATHS.routes.replace(
      "{entityName}",
      this.names.entityName
    );
    const schemaPath = FILE_PATHS.schema.replace(
      "{entityName}",
      this.names.entityName
    );
    const routesGenerated = this.generateFile(
      "Routes",
      TEMPLATE_PATHS.routes,
      routesPath
    );
    const schemaGenerated = this.generateFile(
      "Schema",
      TEMPLATE_PATHS.schema,
      schemaPath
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
        logger.info(`${colors.red}✗ Unknown level: ${level}${colors.reset}`);
        return false;
    }
  }
  async generate() {
    logger.info(
      `\n${colors.bright}${colors.blue}╔════════════════════════════════════════╗${colors.reset}`
    );
    logger.info(
      `${colors.bright}${colors.blue}║     Code Generator for Boilerplate    ║${colors.reset}`
    );
    logger.info(
      `${colors.bright}${colors.blue}╚════════════════════════════════════════╝${colors.reset}\n`
    );

    try {
      this.validate();
      const levelsToGenerate = this.getLevelsToGenerate();

      logger.info(
        `${colors.cyan}Entity:${colors.reset} ${this.names.EntityName} (${this.names.entityName})`
      );
      logger.info(
        `${colors.cyan}Target Level:${colors.reset} ${this.level} (${
          LEVELS[this.level].name
        })`
      );
      logger.info(
        `${colors.cyan}Levels to generate:${
          colors.reset
        } ${levelsToGenerate.join(", ")}`
      );
      logger.info("");

      // Generate all required levels
      for (const level of levelsToGenerate) {
        logger.info(
          `${colors.bright}[Level ${level}: ${LEVELS[level].name}]${colors.reset}`
        );
        this.generateLevel(level);
        logger.info("");
      }
      this.printSummary();
      this.printNextSteps();
    } catch (error) {
      logger.error(
        `\n${colors.red}${colors.bright}✗ Generation failed:${colors.reset} ${error.message}`
      );
      process.exit(1);
    }
  }
  printSummary() {
    logger.info(
      `${colors.bright}${colors.green}╔════════════════════════════════════════╗${colors.reset}`
    );
    logger.info(
      `${colors.bright}${colors.green}║          Generation Complete!          ║${colors.reset}`
    );
    logger.info(
      `${colors.bright}${colors.green}╚════════════════════════════════════════╝${colors.reset}\n`
    );

    logger.info(
      `${colors.green}✓ Generated ${this.generatedFiles.length} file(s)${colors.reset}`
    );
    this.generatedFiles.forEach((file) => {
      logger.info(`  ${colors.green}•${colors.reset} ${file}`);
    });

    if (this.skippedFiles.length > 0) {
      logger.info(
        `\n${colors.yellow}⚠ Skipped ${this.skippedFiles.length} file(s) (already exist)${colors.reset}`
      );
      this.skippedFiles.forEach((file) => {
        logger.info(`  ${colors.yellow}•${colors.reset} ${file}`);
      });
      logger.info(
        `\n${colors.cyan}💡 Use --force flag to overwrite existing files${colors.reset}`
      );
    }
  }

  /**
   * Print next steps for the user
   */
  printNextSteps() {
    logger.info(`\n${colors.bright}${colors.cyan}Next Steps:${colors.reset}`);
    logger.info(
      `${colors.cyan}1.${colors.reset} Review and customize the generated files`
    );
    logger.info(
      `${colors.cyan}2.${colors.reset} Add custom fields to the model in:`
    );
    logger.info(
      `   ${colors.yellow}${FILE_PATHS.model.replace(
        "{entityName}",
        this.names.entityName
      )}${colors.reset}`
    );
    logger.info(
      `${colors.cyan}3.${colors.reset} Update schema validations in:`
    );
    logger.info(
      `   ${colors.yellow}${FILE_PATHS.schema.replace(
        "{entityName}",
        this.names.entityName
      )}${colors.reset}`
    );
    logger.info(
      `${colors.cyan}4.${colors.reset} Register the new components in the DI container:`
    );
    logger.info(`   ${colors.yellow}src/di/loader.js${colors.reset}`);
    logger.info(
      `${colors.cyan}5.${colors.reset} Register routes in your main application:`
    );
    logger.info(
      `   ${colors.yellow}src/app.js or src/server.js${colors.reset}`
    );
    logger.info(
      `${colors.cyan}6.${colors.reset} Run database migrations if needed`
    );
    logger.info("");
  }
}

/**
 * CLI Interface
 */
async function promptUser() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  const question = (query) =>
    new Promise((resolve) => rl.question(query, resolve));

  logger.info(
    `${colors.bright}${colors.blue}Welcome to the Code Generator!${colors.reset}\n`
  );

  const entityName = await question(
    `${colors.cyan}Enter entity name (e.g., product, post, comment):${colors.reset} `
  );
  logger.info(`\n${colors.cyan}Available levels:${colors.reset}`);
  logger.info(`  ${colors.yellow}0${colors.reset} - Model only`);
  logger.info(`  ${colors.yellow}1${colors.reset} - Model + Repository`);
  logger.info(
    `  ${colors.yellow}2${colors.reset} - Model + Repository + Service`
  );
  logger.info(
    `  ${colors.yellow}3${colors.reset} - Model + Repository + Service + Mediator`
  );
  logger.info(
    `  ${colors.yellow}4${colors.reset} - Model + Repository + Service + Mediator + Controller`
  );
  logger.info(
    `  ${colors.yellow}5${colors.reset} - Full stack (Model + Repository + Service + Mediator + Controller + Routes + Schema)`
  );

  const level = await question(
    `\n${colors.cyan}Enter generation level (0-5):${colors.reset} `
  );

  rl.close();

  return { entityName: entityName.trim(), level: level.trim() };
}

/**
 * Parse command line arguments
 */
function parseArgs() {
  const args = process.argv.slice(2);
  const options = {
    force: false,
  };

  let entityName = null;
  let level = null;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--force" || args[i] === "-f") {
      options.force = true;
    } else if (args[i] === "--help" || args[i] === "-h") {
      printHelp();
      process.exit(0);
    } else if (entityName === null) {
      entityName = args[i];
    } else if (level === null) {
      level = args[i];
    }
  }

  return { entityName, level, options };
}
function printHelp() {
  logger.info(`
${colors.bright}${colors.blue}Code Generator - Usage${colors.reset}

${colors.cyan}Interactive Mode:${colors.reset}
  npm run generate

${colors.cyan}Command Line Mode:${colors.reset}
  npm run generate <entity-name> <level> [options]

${colors.cyan}Arguments:${colors.reset}
  entity-name    Name of the entity (e.g., product, post, comment)
  level          Generation level (0-5)

${colors.cyan}Levels:${colors.reset}
  0 - Model only
  1 - Model + Repository
  2 - Model + Repository + Service
  3 - Model + Repository + Service + Mediator
  4 - Model + Repository + Service + Mediator + Controller
  5 - Full stack (includes Routes and Schema)

${colors.cyan}Options:${colors.reset}
  -f, --force    Overwrite existing files
  -h, --help     Show this help message

${colors.cyan}Examples:${colors.reset}
  npm run generate product 5
  npm run generate comment 2 --force
  npm run generate post 5

${colors.cyan}Note:${colors.reset}
  Each level automatically generates all its dependencies.
  For example, level 3 will generate levels 0, 1, 2, and 3.
  `);
}
async function main() {
  try {
    const { entityName, level, options } = parseArgs();

    let finalEntityName = entityName;
    let finalLevel = level;
    if (!entityName || !level) {
      const userInput = await promptUser();
      finalEntityName = userInput.entityName;
      finalLevel = userInput.level;
    }
    const generator = new CodeGenerator(finalEntityName, finalLevel, options);
    await generator.generate();
  } catch (error) {
    logger.error(
      `${colors.red}${colors.bright}Error:${colors.reset} ${error.message}`
    );
    process.exit(1);
  }
}
if (require.main === module) {
  main();
}

module.exports = { CodeGenerator, utils, LEVELS };
