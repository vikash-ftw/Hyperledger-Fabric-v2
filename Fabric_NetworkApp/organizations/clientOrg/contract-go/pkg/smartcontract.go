/*
A Fabric Ledger SmartContract in Go

Author - Vikash Batham
*/

package pkg

import (
	"encoding/json"
	"fmt"
	"strconv"
	"time"

	"github.com/hyperledger/fabric-chaincode-go/v2/shim"
	"github.com/hyperledger/fabric-contract-api-go/v2/contractapi"
)

// Caps every non-paginated iterator so one query can't exhaust chaincode memory
const maxResults = 100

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
			Timestamp: mod.Timestamp.AsTime().Format("2006-01-02T15:04:05.000Z"),
			IsDelete:  mod.IsDelete,
		}
		if !mod.IsDelete {
			entry.Record = decodeRecord(mod.Value)
		}
		results = append(results, entry)
	}
	return results, nil
}

// SmartContract provides functions for managing an Asset
type SmartContract struct {
	contractapi.Contract
}

// Product stores product details
type Product struct {
	ProductNumber       string    `json:"productNumber"`
	ProductManufacturer string    `json:"productManufacturer"`
	ProductName         string    `json:"productName"`
	ProductOwnerName    string    `json:"productOwnerName"`
	CreatedAt           time.Time `json:"createdAt"`
	UpdatedAt           time.Time `json:"updatedAt"`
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
	return assetJSON != nil, nil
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

	exists, err := s.AssetExists(ctx, productNumber)
	if err != nil {
		return "", err
	}
	if exists {
		return "", fmt.Errorf("The product with id - %s already exists!", productNumber)
	}

	txTime, err := ctx.GetStub().GetTxTimestamp()
	if err != nil {
		return "", fmt.Errorf("failed to get timestamp: %v", err)
	}
	timestamp := time.Unix(txTime.Seconds, int64(txTime.Nanos))

	product := Product{
		ProductNumber:       productNumber,
		ProductManufacturer: productManufacturer,
		ProductName:         productName,
		ProductOwnerName:    productOwnerName,
		CreatedAt:           timestamp,
		UpdatedAt:           timestamp,
	}

	productJSON, err := json.Marshal(product)
	if err != nil {
		return "", fmt.Errorf("failed to marshal product: %v", err)
	}

	// set event
	err = ctx.GetStub().SetEvent("addProductEvent", productJSON)
	if err != nil {
		return "", fmt.Errorf("failed to set event: %v", err)
	}

	// put state
	err = ctx.GetStub().PutState(productNumber, productJSON)
	if err != nil {
		return "", fmt.Errorf("failed to put state: %v", err)
	}

	return string(productJSON), nil
}

// GetProductData retrieves product data
func (s *SmartContract) GetProductData(ctx contractapi.TransactionContextInterface, productNumber string) (string, error) {
	productJSON, err := ctx.GetStub().GetState(productNumber)
	if err != nil {
		return "", fmt.Errorf("failed to read world state: %v", err)
	}
	if productJSON == nil {
		return "", fmt.Errorf("The product with id - %s does not exists!", productNumber)
	}

	return string(productJSON), nil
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

	resultJSON, err := json.Marshal(results)
	if err != nil {
		return "", fmt.Errorf("failed to marshal history: %v", err)
	}
	return string(resultJSON), nil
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

	resultJSON, err := json.Marshal(results)
	if err != nil {
		return "", fmt.Errorf("failed to marshal results: %v", err)
	}
	return string(resultJSON), nil
}

// GetProductDataByRangeWithPagination returns one page of the range; read-only transactions only
func (s *SmartContract) GetProductDataByRangeWithPagination(
	ctx contractapi.TransactionContextInterface,
	startKey string,
	endKey string,
	pageSize string,
	bookmark string,
) (string, error) {
	size, err := strconv.Atoi(pageSize)
	if err != nil || size < 1 || size > maxResults {
		return "", fmt.Errorf("pageSize parameter is not a valid number (1-%d)!", maxResults)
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

	resultJSON, err := json.Marshal(paginatedResult{
		FetchedRecords: records,
		Metadata: pageMetadata{
			Bookmark:            nextBookmark,
			FetchedRecordsCount: metadata.GetFetchedRecordsCount(),
		},
	})
	if err != nil {
		return "", fmt.Errorf("failed to marshal results: %v", err)
	}
	return string(resultJSON), nil
}
