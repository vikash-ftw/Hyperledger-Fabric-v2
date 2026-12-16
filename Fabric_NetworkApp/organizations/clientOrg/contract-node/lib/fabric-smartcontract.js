/**
 * A Fabric Ledger SmartContract in JS
 *
 * Author - Vikash Batham
 *
 */

"use strict";
// Fabric smart contract handler class
const { Contract } = require("fabric-contract-api");

const WRITER_MSPS = ["Org1MSP"];
const QUERYABLE_FIELDS = ["productOwnerName", "productName"];
// Caps every non-paginated iterator so one query can't exhaust chaincode memory
const MAX_RESULTS = 100;

/**
 *
 * Define FabricLedger smart contract by extending Fabric Contract class
 *
 */
class FabricSmartContract extends Contract {
  async InitLedger(ctx) {
    console.info("--- Ledger initialized ---");
  }

  // Check if asset exist with given ID - return true(boolean) if exists
  async assetExists(ctx, id) {
    const assetJson = await ctx.stub.getState(id);
    return !!assetJson && assetJson.length > 0;
  }

  _requireWriter(ctx) {
    const mspId = ctx.clientIdentity.getMSPID();
    if (!WRITER_MSPS.includes(mspId)) {
      throw new Error(`Caller MSP ${mspId} is not authorized for this operation`);
    }
  }

  async _richQuery(run) {
    try {
      return await run();
    } catch (err) {
      if (/not supported for leveldb/i.test(err.message)) {
        throw new Error("Rich queries require CouchDB state database (STATE_DATABASE=couchdb)");
      }
      throw err;
    }
  }

  // Only exact-match string selectors on whitelisted fields; blocks CouchDB operators like {"$gt": ""}
  _buildSelector(selectorQueryString) {
    let selector;
    try {
      selector = JSON.parse(selectorQueryString);
    } catch (error) {
      throw new Error("Invalid selector: not valid JSON");
    }
    if (typeof selector !== "object" || selector === null || Array.isArray(selector)) {
      throw new Error("Invalid selector: must be a JSON object");
    }
    const entries = Object.entries(selector);
    if (
      entries.length === 0 ||
      !entries.every(
        ([field, value]) =>
          QUERYABLE_FIELDS.includes(field) && typeof value === "string" && value.trim() !== ""
      )
    ) {
      throw new Error(`Invalid selector: allowed fields are ${QUERYABLE_FIELDS.join(", ")} with string values`);
    }
    return selector;
  }

  async _collect(iterator, limit = MAX_RESULTS) {
    const results = [];
    try {
      while (true) {
        const res = await iterator.next();
        if (res.value && res.value.value.toString()) {
          if (results.length >= limit) {
            throw new Error(`Result set exceeds ${limit} records; use the paginated query or narrow the query`);
          }
          const Key = res.value.key;
          let Record;
          try {
            Record = JSON.parse(res.value.value.toString("utf8"));
          } catch (error) {
            Record = res.value.value.toString("utf8");
          }
          results.push({ Key, Record });
        }
        if (res.done) {
          return results;
        }
      }
    } finally {
      await iterator.close();
    }
  }

  async _collectHistory(iterator, limit = MAX_RESULTS) {
    const results = [];
    try {
      while (true) {
        const res = await iterator.next();
        if (res.value) {
          if (results.length >= limit) {
            throw new Error(`History exceeds ${limit} records`);
          }
          const { txId, timestamp, isDelete, value } = res.value;
          let Record = null;
          if (!isDelete) {
            try {
              Record = JSON.parse(value.toString("utf8"));
            } catch (error) {
              Record = value.toString("utf8");
            }
          }
          const millis = Number(timestamp.seconds) * 1000 + Math.floor(timestamp.nanos / 1e6);
          results.push({ txId, timestamp: new Date(millis).toISOString(), isDelete, Record });
        }
        if (res.done) {
          return results;
        }
      }
    } finally {
      await iterator.close();
    }
  }

  /**
   * Create product
   *
   * @param {Context} ctx the transaction context
   * @param {String} productNumber unique identifier for this product
   * @param {String} productManufacturer
   * @param {String} productName
   * @param {String} productOwnerName name of the owner to which it belongs
   */

  // Create An Asset
  async addProductData(
    ctx,
    productNumber,
    productManufacturer,
    productName,
    productOwnerName
  ) {
    console.info("============= START : addProductData =============");
    this._requireWriter(ctx);
    // check if asset already exist
    const exists = await this.assetExists(ctx, productNumber);
    if (exists) {
      throw new Error(`The product with id - ${productNumber} already exist!`);
    }
    const timestamp = ctx.stub.getDateTimestamp();
    const product = {
      productNumber,
      productManufacturer,
      productName,
      productOwnerName,
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    // JSON obj stringify
    const assetJSON = JSON.stringify(product);
    console.info(`--- asset : ${assetJSON} ---`);
    // create Buffer
    const assetBuffer = Buffer.from(assetJSON);
    // add event
    ctx.stub.setEvent("addProductEvent", assetBuffer);
    // perform txn
    await ctx.stub.putState(productNumber, assetBuffer);
    console.info("-- Performed Context Txn --");
    return assetJSON;
  }

  // Fetch an Asset
  async getProductData(ctx, productNumber) {
    console.info(
      "============= START: Get ProductData by productNumber ============="
    );
    // fetching data from global state
    const assetJSON = await ctx.stub.getState(productNumber);
    if (!assetJSON || assetJSON.length === 0) {
      throw new Error(`The product with id - ${productNumber} does not exist!`);
    }

    return assetJSON.toString();
  }

  // Asset Transfer Scenario (Update Asset)
  async updateProductOwner(ctx, productNumber, oldOwnerName, newOwnerName) {
    console.info("============= START: update Product's Owner =============");
    this._requireWriter(ctx);
    // calling getProductData to fetch the asset
    const assetString = await this.getProductData(ctx, productNumber);
    const assetJSON = JSON.parse(assetString);
    if (assetJSON.productOwnerName !== oldOwnerName) {
      throw new Error(
        `Product's current owner name is not matching with given owner name - ${oldOwnerName}`
      );
    }
    const timestamp = ctx.stub.getDateTimestamp();
    assetJSON.productOwnerName = newOwnerName;
    assetJSON.updatedAt = timestamp;
    const updatedJSON = JSON.stringify(assetJSON);
    // create Buffer
    const assetBuffer = Buffer.from(updatedJSON);
    // add event
    ctx.stub.setEvent("updateProductEvent", assetBuffer);
    await ctx.stub.putState(productNumber, assetBuffer);
    console.info("-- Performed Context Txn for update --");
    return updatedJSON;
  }

  // Delete an asset
  async deleteProduct(ctx, productNumber) {
    console.info("============= START: Delete Product Asset =============");
    this._requireWriter(ctx);
    // check if asset exist or not
    const exists = await this.assetExists(ctx, productNumber);
    if (!exists) {
      throw new Error(`The product with id - ${productNumber} does not exist!`);
    }
    // add event
    ctx.stub.setEvent("deleteProductEvent", Buffer.from(productNumber));
    await ctx.stub.deleteState(productNumber);
    console.info("-- Performed Context Txn for delete --");
    return productNumber;
  }

  // Fetch an asset by Rich-Query (only supported in couchDB)
  async queryProductData(ctx, selectorQueryString) {
    console.info(
      "============= START: Performing Query on Product Asset ============="
    );
    const query = { selector: this._buildSelector(selectorQueryString) };
    console.info(`**-- Query: ${JSON.stringify(query)} --**`);

    const iterator = await this._richQuery(() => ctx.stub.getQueryResult(JSON.stringify(query)));
    return JSON.stringify(await this._collect(iterator));
  }

  // Fetch an asset by Rich-Query with Pagination (only supported in couchDB)
  async queryProductDataByPagination(ctx, selectorQueryString, pageSize, bookmark) {
    console.info(
      "============= START: Performing Query on Product Asset with Pagination Support ============="
    );
    const query = { selector: this._buildSelector(selectorQueryString) };
    const size = Number(pageSize);
    if (!Number.isInteger(size) || size < 1 || size > MAX_RESULTS) {
      throw new Error(`pageSize parameter is not a valid number (1-${MAX_RESULTS})!`);
    }
    if (typeof bookmark !== "string") {
      throw new Error("bookmark parameter is not a valid string!");
    }
    console.info(`**-- Query: ${JSON.stringify(query)}, PageSize: ${size}, Bookmark: ${bookmark} --**`);

    const paginationQueryResponse = await this._richQuery(() =>
      ctx.stub.getQueryResultWithPagination(JSON.stringify(query), size, bookmark)
    );
    const fetchedRecords = await this._collect(paginationQueryResponse.iterator, size);
    return JSON.stringify({ fetchedRecords, metadata: paginationQueryResponse.metadata });
  }

  // Fetch the history for key
  async getHistoryForKey(ctx, key) {
    console.info("============= START: getHistoryForKey =============");
    console.info(`-- Key : ${key} --`);
    const iterator = await ctx.stub.getHistoryForKey(key);
    return JSON.stringify(await this._collectHistory(iterator));
  }

  // Composite Key based data
  async addProductDataWithCompositeKey(ctx, productNumber, productManufacturer, productName, productOwnerName) {
    console.info("============= START : addProductDataWithCompositeKey =============");
    this._requireWriter(ctx);

    // create composite key
    const compositeKey = ctx.stub.createCompositeKey("ProductOwnership", [productNumber, productOwnerName]);
    console.info(`-- CompositeKey : ${compositeKey} --`);

    if (await this.assetExists(ctx, compositeKey)) {
      throw new Error(`The product with id - ${productNumber} and owner - ${productOwnerName} already exist!`);
    }

    const timestamp = ctx.stub.getDateTimestamp();
    const product = {
      productNumber,
      productManufacturer,
      productName,
      productOwnerName,
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    // JSON obj stringify
    const assetJSON = JSON.stringify(product);
    console.info(`--- asset : ${assetJSON} ---`);
    // create Buffer
    const assetBuffer = Buffer.from(assetJSON);
    // add event
    ctx.stub.setEvent("addProductDataCompositeKeyEvent", assetBuffer);
    // perform txn
    await ctx.stub.putState(compositeKey, assetBuffer);
    console.info("-- Performed Context Txn --");
    return assetJSON;
  }

  // Partial Composite Key based State Data Query
  async getProductDataByPartialCompositeKey(ctx, objectType, attributes) {
    console.info(
      "============= START: Performing Query on Product Asset with Composite Key ============="
    );

    // attributes arrive as a JSON array string from the app; a plain string is treated as a single attribute
    let attributeList;
    try {
      attributeList = JSON.parse(attributes);
    } catch (error) {
      attributeList = attributes;
    }
    if (typeof attributeList === "string") {
      attributeList = [attributeList];
    }
    if (!Array.isArray(attributeList) || !attributeList.every((a) => typeof a === "string")) {
      throw new Error("attributes parameter is not a valid string array!");
    }
    console.info(`Partial Composite Key - ObjectType: ${objectType}, Attributes: ${attributeList}`);

    const iterator = await ctx.stub.getStateByPartialCompositeKey(objectType, attributeList);
    return JSON.stringify(await this._collect(iterator));
  }

  // Get the data b/w startKey and endKey
  async getProductDataByRange(ctx, startKey, endKey) {
    console.info(
      "============= START: Performing Query on Product Asset by Range ============="
    );
    console.log(`-- startKey: ${startKey}, endKey: ${endKey} --`);

    const iterator = await ctx.stub.getStateByRange(startKey, endKey);
    return JSON.stringify(await this._collect(iterator));
  }

  // Get the data b/w startKey and endKey, one page at a time (read-only transactions only)
  async getProductDataByRangeWithPagination(ctx, startKey, endKey, pageSize, bookmark) {
    console.info(
      "============= START: Performing Query on Product Asset by Range with Pagination Support ============="
    );
    const size = Number(pageSize);
    if (!Number.isInteger(size) || size < 1 || size > MAX_RESULTS) {
      throw new Error(`pageSize parameter is not a valid number (1-${MAX_RESULTS})!`);
    }
    if (typeof bookmark !== "string") {
      throw new Error("bookmark parameter is not a valid string!");
    }
    console.info(`-- startKey: ${startKey}, endKey: ${endKey}, PageSize: ${size}, Bookmark: ${bookmark} --`);

    const { iterator, metadata } = await ctx.stub.getStateByRangeWithPagination(startKey, endKey, size, bookmark);
    const fetchedRecords = await this._collect(iterator, size);
    // CouchDB returns endKey as the bookmark of the last page, LevelDB returns ""
    if (endKey !== "" && metadata.bookmark === endKey) {
      metadata.bookmark = "";
    }
    return JSON.stringify({ fetchedRecords, metadata });
  }

}

module.exports = FabricSmartContract;
