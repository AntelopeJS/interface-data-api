import { MongoMemoryServer } from "mongodb-memory-server-core";
import {
  defineConfig,
  type ModuleSourcePackage,
} from "@antelopejs/interface-core/config";

const TEST_DATABASE = "antelopejs_test";

interface TestDatabase {
  source: ModuleSourcePackage;
  config: () => Promise<object>;
}

let mongod: MongoMemoryServer | undefined;

const mongodb: TestDatabase = {
  source: {
    type: "package",
    package: "@antelopejs/mongodb",
    version: "1.10.0",
  },
  async config() {
    if (process.env.MONGO_URL) {
      return {
        url: process.env.MONGO_URL,
        database: process.env.MONGO_DATABASE ?? TEST_DATABASE,
      };
    }
    mongod = await MongoMemoryServer.create();
    return { url: mongod.getUri(), database: TEST_DATABASE };
  },
};

const postgres: TestDatabase = {
  source: {
    type: "package",
    package: "@antelopejs/postgres",
    version: "0.4.15",
  },
  async config() {
    return {
      url:
        process.env.PG_TEST_URL ??
        `postgres://postgres:root@127.0.0.1:5432/${TEST_DATABASE}`,
    };
  },
};

const rethinkdb: TestDatabase = {
  source: {
    type: "package",
    package: "@antelopejs/rethinkdb",
    version: "1.10.14",
  },
  async config() {
    return {
      pool: {
        pool: true,
        cursor: false,
        silent: true,
        user: "admin",
        password: "",
        discovery: false,
        host: "127.0.0.1",
        port: 28015,
      },
    };
  },
};

function SelectedDatabase(name = "mongodb"): TestDatabase {
  if (name === "mongodb") return mongodb;
  if (name === "postgres") return postgres;
  if (name === "rethinkdb") return rethinkdb;
  throw new Error(
    `DATA_API_TEST_DATABASE must be mongodb, postgres or rethinkdb, got ${name}`,
  );
}

const database = SelectedDatabase(process.env.DATA_API_TEST_DATABASE);

export default defineConfig({
  name: "interface-data-api-test",
  cacheFolder: ".antelope/cache",
  modules: {
    local: {
      source: { type: "local", path: "." },
      importOverrides: {
        "@antelopejs/interface-api": "api",
        "@antelopejs/interface-database": "database",
      },
    },
    database: { source: database.source },
    api: {
      source: { type: "local", path: "node_modules/@antelopejs/api" },
      config: {
        publicBaseUrl: "http://127.0.0.1:5010",
        servers: [{ protocol: "http", host: "127.0.0.1", port: 5010 }],
      },
    },
  },
  test: {
    folder: "dist/tests",
    async setup() {
      return { modules: { database: { config: await database.config() } } };
    },
    async cleanup() {
      await mongod?.stop();
    },
  },
});
