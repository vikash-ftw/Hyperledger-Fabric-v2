/*
A Fabric Ledger SmartContract in Go

Author - Vikash Batham
*/

package pkg

import (
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"

	"github.com/hyperledger/fabric-chaincode-go/v2/shim"
	"github.com/hyperledger/fabric-contract-api-go/v2/contractapi"
)

// Caps every non-paginated iterator so one query can't exhaust chaincode memory
const maxResults = 100

// Same format as the Node chaincode
const timeFormat = "2006-01-02T15:04:05.000Z"

var writerMSPs = []string{"Org1MSP"}
var queryableFields = []string{"productOwnerName", "productName"}

// SmartContract provides functions for managing an Asset
type SmartContract struct {
	contractapi.Contract
}

// Product stores product details
type Product struct {
	ProductNumber       string `json:"productNumber"`
	ProductManufacturer string `json:"productManufacturer"`
	ProductName         string `json:"productName"`
	ProductOwnerName    string `json:"productOwnerName"`
	CreatedAt           string `json:"createdAt"`
	UpdatedAt           string `json:"updatedAt"`
}

type queryResult struct {
	Key    string `json:"Key"`
	Record any    `json:"Record"`
}

type historyResult struct {
	TxID      string `json:"txId"`
	Timestamp string `json:"timestamp"`
	IsDelete  bool   `json:"isDelete"`
	Record    any    `json:"Record"`
}

type pageMetadata struct {
	Bookmark            string `json:"bookmark"`
	FetchedRecordsCount int32  `json:"fetchedRecordsCount"`
}

type paginatedResult struct {
	FetchedRecords []queryResult `json:"fetchedRecords"`
	Metadata       pageMetadata  `json:"metadata"`
}

func requireWriter(ctx contractapi.TransactionContextInterface) error {
	mspID, err := ctx.GetClientIdentity().GetMSPID()
	if err != nil {
		return fmt.Errorf("failed to get caller MSP: %v", err)
	}
	if !slices.Contains(writerMSPs, mspID) {
		return fmt.Errorf("Caller MSP %s is not authorized for this operation", mspID)
	}
	return nil
}

func txTime(ctx contractapi.TransactionContextInterface) (string, error) {
	timestamp, err := ctx.GetStub().GetTxTimestamp()
	if err != nil {
		return "", fmt.Errorf("failed to get timestamp: %v", err)
	}
	return timestamp.AsTime().Format(timeFormat), nil
}

func toJSON(value any) (string, error) {
	valueJSON, err := json.Marshal(value)
	if err != nil {
		return "", fmt.Errorf("failed to marshal result: %v", err)
	}
	return string(valueJSON), nil
}

// buildQuery allows only exact-match string selectors on whitelisted fields; blocks CouchDB operators like {"$gt": ""}
func buildQuery(selectorQueryString string) (string, error) {
	var parsed any
	if err := json.Unmarshal([]byte(selectorQueryString), &parsed); err != nil {
		return "", errors.New("Invalid selector: not valid JSON")
	}
	selector, ok := parsed.(map[string]any)
	if !ok {
		return "", errors.New("Invalid selector: must be a JSON object")
	}

	valid := len(selector) > 0
	for field, value := range selector {
		text, isString := value.(string)
		valid = valid && slices.Contains(queryableFields, field) && isString && strings.TrimSpace(text) != ""
	}
	if !valid {
		return "", fmt.Errorf("Invalid selector: allowed fields are %s with string values", strings.Join(queryableFields, ", "))
	}
	return toJSON(map[string]any{"selector": selector})
}

func richQueryError(err error) error {
	if strings.Contains(strings.ToLower(err.Error()), "not supported for leveldb") {
		return errors.New("Rich queries require CouchDB state database (STATE_DATABASE=couchdb)")
	}
	return fmt.Errorf("failed to run query: %v", err)
}

func parsePageSize(pageSize string) (int, error) {
	size, err := strconv.Atoi(pageSize)
	if err != nil || size < 1 || size > maxResults {
		return 0, fmt.Errorf("pageSize parameter is not a valid number (1-%d)!", maxResults)
	}
	return size, nil
}

func decodeRecord(value []byte) any {
	if json.Valid(value) {
		return json.RawMessage(value)
	}
	return string(value)
}

func collect(iterator shim.StateQueryIteratorInterface, limit int) ([]queryResult, error) {
	defer iterator.Close()

	results := []queryResult{}
	for iterator.HasNext() {
		kv, err := iterator.Next()
		if err != nil {
			return nil, fmt.Errorf("failed to read next result: %v", err)
		}
		if len(kv.Value) == 0 {
			continue
		}
		if len(results) >= limit {
			return nil, fmt.Errorf("Result set exceeds %d records; use the paginated query or narrow the query", limit)
		}
		results = append(results, queryResult{Key: kv.Key, Record: decodeRecord(kv.Value)})
	}
	return results, nil
}

func collectHistory(iterator shim.HistoryQueryIteratorInterface, limit int) ([]historyResult, error) {
	defer iterator.Close()

	results := []historyResult{}
	for iterator.HasNext() {
		mod, err := iterator.Next()
		if err != nil {
			return nil, fmt.Errorf("failed to read next history entry: %v", err)
		}
		if len(results) >= limit {
			return nil, fmt.Errorf("History exceeds %d records", limit)
		}
		entry := historyResult{
			TxID:      mod.TxId,
			Timestamp: mod.Timestamp.AsTime().Format(timeFormat),
			IsDelete:  mod.IsDelete,
		}
		if !mod.IsDelete {
			entry.Record = decodeRecord(mod.Value)
		}
		results = append(results, entry)
	}
	return results, nil
}

func putProduct(ctx contractapi.TransactionContextInterface, key string, product Product, eventName string) (string, error) {
	productJSON, err := json.Marshal(product)
	if err != nil {
		return "", fmt.Errorf("failed to marshal product: %v", err)
	}
	if err := ctx.GetStub().SetEvent(eventName, productJSON); err != nil {
		return "", fmt.Errorf("failed to set event: %v", err)
	}
	if err := ctx.GetStub().PutState(key, productJSON); err != nil {
		return "", fmt.Errorf("failed to put state: %v", err)
	}
	return string(productJSON), nil
}

// InitLedger initializes the ledger
func (s *SmartContract) InitLedger(ctx contractapi.TransactionContextInterface) error {
	fmt.Println("--- Ledger initialized ---")
	return nil
}

// AssetExists returns true if the product exists
func (s *SmartContract) AssetExists(ctx contractapi.TransactionContextInterface, id string) (bool, error) {
	assetJSON, err := ctx.GetStub().GetState(id)
	if err != nil {
		return false, fmt.Errorf("failed to read from world state: %v", err)
	}
	return len(assetJSON) > 0, nil
}

// AddProductData creates a new product
func (s *SmartContract) AddProductData(
	ctx contractapi.TransactionContextInterface,
	productNumber string,
	productManufacturer string,
	productName string,
	productOwnerName string,
) (string, error) {
	fmt.Println("============= START : AddProductData =============")
	if err := requireWriter(ctx); err != nil {
		return "", err
	}

	exists, err := s.AssetExists(ctx, productNumber)
	if err != nil {
		return "", err
	}
	if exists {
		return "", fmt.Errorf("The product with id - %s already exist!", productNumber)
	}

	timestamp, err := txTime(ctx)
	if err != nil {
		return "", err
	}
	product := Product{
		ProductNumber:       productNumber,
		ProductManufacturer: productManufacturer,
		ProductName:         productName,
		ProductOwnerName:    productOwnerName,
		CreatedAt:           timestamp,
		UpdatedAt:           timestamp,
	}
	return putProduct(ctx, productNumber, product, "addProductEvent")
}

// GetProductData retrieves product data
func (s *SmartContract) GetProductData(ctx contractapi.TransactionContextInterface, productNumber string) (string, error) {
	productJSON, err := ctx.GetStub().GetState(productNumber)
	if err != nil {
		return "", fmt.Errorf("failed to read world state: %v", err)
	}
	if len(productJSON) == 0 {
		return "", fmt.Errorf("The product with id - %s does not exist!", productNumber)
	}
	return string(productJSON), nil
}

// UpdateProductOwner transfers a product to a new owner
func (s *SmartContract) UpdateProductOwner(
	ctx contractapi.TransactionContextInterface,
	productNumber string,
	oldOwnerName string,
	newOwnerName string,
) (string, error) {
	fmt.Println("============= START : UpdateProductOwner =============")
	if err := requireWriter(ctx); err != nil {
		return "", err
	}

	productJSON, err := s.GetProductData(ctx, productNumber)
	if err != nil {
		return "", err
	}
	var product Product
	if err := json.Unmarshal([]byte(productJSON), &product); err != nil {
		return "", fmt.Errorf("failed to unmarshal product: %v", err)
	}
	if product.ProductOwnerName != oldOwnerName {
		return "", fmt.Errorf("Product's current owner name is not matching with given owner name - %s", oldOwnerName)
	}

	timestamp, err := txTime(ctx)
	if err != nil {
		return "", err
	}
	product.ProductOwnerName = newOwnerName
	product.UpdatedAt = timestamp
	return putProduct(ctx, productNumber, product, "updateProductEvent")
}

// DeleteProduct removes a product and returns its product number
func (s *SmartContract) DeleteProduct(ctx contractapi.TransactionContextInterface, productNumber string) (string, error) {
	fmt.Println("============= START : DeleteProduct =============")
	if err := requireWriter(ctx); err != nil {
		return "", err
	}

	exists, err := s.AssetExists(ctx, productNumber)
	if err != nil {
		return "", err
	}
	if !exists {
		return "", fmt.Errorf("The product with id - %s does not exist!", productNumber)
	}

	if err := ctx.GetStub().SetEvent("deleteProductEvent", []byte(productNumber)); err != nil {
		return "", fmt.Errorf("failed to set event: %v", err)
	}
	if err := ctx.GetStub().DelState(productNumber); err != nil {
		return "", fmt.Errorf("failed to delete state: %v", err)
	}
	return productNumber, nil
}

// QueryProductData runs a rich query (only supported in CouchDB)
func (s *SmartContract) QueryProductData(ctx contractapi.TransactionContextInterface, selectorQueryString string) (string, error) {
	query, err := buildQuery(selectorQueryString)
	if err != nil {
		return "", err
	}

	iterator, err := ctx.GetStub().GetQueryResult(query)
	if err != nil {
		return "", richQueryError(err)
	}
	results, err := collect(iterator, maxResults)
	if err != nil {
		return "", err
	}
	return toJSON(results)
}

// QueryProductDataByPagination returns one page of a rich query (only supported in CouchDB)
func (s *SmartContract) QueryProductDataByPagination(
	ctx contractapi.TransactionContextInterface,
	selectorQueryString string,
	pageSize string,
	bookmark string,
) (string, error) {
	query, err := buildQuery(selectorQueryString)
	if err != nil {
		return "", err
	}
	size, err := parsePageSize(pageSize)
	if err != nil {
		return "", err
	}

	iterator, metadata, err := ctx.GetStub().GetQueryResultWithPagination(query, int32(size), bookmark)
	if err != nil {
		return "", richQueryError(err)
	}
	records, err := collect(iterator, size)
	if err != nil {
		return "", err
	}
	return toJSON(paginatedResult{
		FetchedRecords: records,
		Metadata: pageMetadata{
			Bookmark:            metadata.GetBookmark(),
			FetchedRecordsCount: metadata.GetFetchedRecordsCount(),
		},
	})
}

// GetHistoryForKey returns every change made to a key, including deletes
func (s *SmartContract) GetHistoryForKey(ctx contractapi.TransactionContextInterface, key string) (string, error) {
	iterator, err := ctx.GetStub().GetHistoryForKey(key)
	if err != nil {
		return "", fmt.Errorf("failed to get history: %v", err)
	}
	results, err := collectHistory(iterator, maxResults)
	if err != nil {
		return "", err
	}
	return toJSON(results)
}

// AddProductDataWithCompositeKey creates a product stored under its number and owner
func (s *SmartContract) AddProductDataWithCompositeKey(
	ctx contractapi.TransactionContextInterface,
	productNumber string,
	productManufacturer string,
	productName string,
	productOwnerName string,
) (string, error) {
	fmt.Println("============= START : AddProductDataWithCompositeKey =============")
	if err := requireWriter(ctx); err != nil {
		return "", err
	}

	compositeKey, err := ctx.GetStub().CreateCompositeKey("ProductOwnership", []string{productNumber, productOwnerName})
	if err != nil {
		return "", fmt.Errorf("failed to create composite key: %v", err)
	}
	exists, err := s.AssetExists(ctx, compositeKey)
	if err != nil {
		return "", err
	}
	if exists {
		return "", fmt.Errorf("The product with id - %s and owner - %s already exist!", productNumber, productOwnerName)
	}

	timestamp, err := txTime(ctx)
	if err != nil {
		return "", err
	}
	product := Product{
		ProductNumber:       productNumber,
		ProductManufacturer: productManufacturer,
		ProductName:         productName,
		ProductOwnerName:    productOwnerName,
		CreatedAt:           timestamp,
		UpdatedAt:           timestamp,
	}
	return putProduct(ctx, compositeKey, product, "addProductDataCompositeKeyEvent")
}

// GetProductDataByPartialCompositeKey takes attributes as a JSON string array; a plain string is a single attribute
func (s *SmartContract) GetProductDataByPartialCompositeKey(
	ctx contractapi.TransactionContextInterface,
	objectType string,
	attributes string,
) (string, error) {
	var parsed any
	if err := json.Unmarshal([]byte(attributes), &parsed); err != nil {
		parsed = attributes
	}
	if text, ok := parsed.(string); ok {
		parsed = []any{text}
	}
	values, valid := parsed.([]any)
	attributeList := []string{}
	for _, value := range values {
		text, isString := value.(string)
		valid = valid && isString
		attributeList = append(attributeList, text)
	}
	if !valid {
		return "", errors.New("attributes parameter is not a valid string array!")
	}

	iterator, err := ctx.GetStub().GetStateByPartialCompositeKey(objectType, attributeList)
	if err != nil {
		return "", fmt.Errorf("failed to get state by partial composite key: %v", err)
	}
	results, err := collect(iterator, maxResults)
	if err != nil {
		return "", err
	}
	return toJSON(results)
}

// GetProductDataByRange returns the data between startKey (inclusive) and endKey (exclusive)
func (s *SmartContract) GetProductDataByRange(ctx contractapi.TransactionContextInterface, startKey string, endKey string) (string, error) {
	iterator, err := ctx.GetStub().GetStateByRange(startKey, endKey)
	if err != nil {
		return "", fmt.Errorf("failed to get state by range: %v", err)
	}
	results, err := collect(iterator, maxResults)
	if err != nil {
		return "", err
	}
	return toJSON(results)
}

// GetProductDataByRangeWithPagination returns one page of the range; read-only transactions only
func (s *SmartContract) GetProductDataByRangeWithPagination(
	ctx contractapi.TransactionContextInterface,
	startKey string,
	endKey string,
	pageSize string,
	bookmark string,
) (string, error) {
	size, err := parsePageSize(pageSize)
	if err != nil {
		return "", err
	}

	iterator, metadata, err := ctx.GetStub().GetStateByRangeWithPagination(startKey, endKey, int32(size), bookmark)
	if err != nil {
		return "", fmt.Errorf("failed to get state by range with pagination: %v", err)
	}
	records, err := collect(iterator, size)
	if err != nil {
		return "", err
	}

	// CouchDB returns endKey as the bookmark of the last page, LevelDB returns ""
	nextBookmark := metadata.GetBookmark()
	if endKey != "" && nextBookmark == endKey {
		nextBookmark = ""
	}
	return toJSON(paginatedResult{
		FetchedRecords: records,
		Metadata: pageMetadata{
			Bookmark:            nextBookmark,
			FetchedRecordsCount: metadata.GetFetchedRecordsCount(),
		},
	})
}
