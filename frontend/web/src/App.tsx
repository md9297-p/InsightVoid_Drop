import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface AirdropData {
  id: string;
  name: string;
  chain: string;
  encryptedValue: string;
  timestamp: number;
  creator: string;
  publicValue1: number;
  publicValue2: number;
  isVerified: boolean;
  decryptedValue: number;
  description: string;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [airdrops, setAirdrops] = useState<AirdropData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending" as const, 
    message: "" 
  });
  const [newAirdropData, setNewAirdropData] = useState({ 
    name: "", 
    value: "", 
    chain: "Ethereum", 
    description: "" 
  });
  const [selectedAirdrop, setSelectedAirdrop] = useState<AirdropData | null>(null);
  const [decryptedData, setDecryptedData] = useState<number | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterChain, setFilterChain] = useState("all");
  const [userHistory, setUserHistory] = useState<string[]>([]);
  const [stats, setStats] = useState({
    total: 0,
    verified: 0,
    totalValue: 0,
    avgValue: 0
  });

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized) return;
      if (fhevmInitializing) return;
      
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };

    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };

    loadDataAndContract();
  }, [isConnected]);

  useEffect(() => {
    calculateStats();
  }, [airdrops]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        console.warn('No contract available');
        setAirdrops([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const airdropsList: AirdropData[] = [];
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          airdropsList.push({
            id: businessId,
            name: businessData.name,
            chain: "Ethereum",
            encryptedValue: "0x...",
            timestamp: Number(businessData.timestamp),
            creator: businessData.creator,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0,
            description: businessData.description
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      
      setAirdrops(airdropsList);
    } catch (e) {
      console.error('Failed to load data:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setAirdrops([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const calculateStats = () => {
    const total = airdrops.length;
    const verified = airdrops.filter(a => a.isVerified).length;
    const totalValue = airdrops.reduce((sum, a) => sum + (a.decryptedValue || 0), 0);
    const avgValue = total > 0 ? totalValue / total : 0;
    
    setStats({ total, verified, totalValue, avgValue });
  };

  const handleCheckAvailable = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) throw new Error("No contract");
      
      const available = await contract.isAvailable();
      setTransactionStatus({ 
        visible: true, 
        status: "success", 
        message: "Contract is available: " + available 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
    } catch (e) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Check failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  const createAirdrop = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreating(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating airdrop with FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("No contract");
      
      const value = parseInt(newAirdropData.value) || 0;
      const businessId = `airdrop-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, value);
      
      const tx = await contract.createBusinessData(
        businessId,
        newAirdropData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        0,
        0,
        newAirdropData.description
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for transaction..." });
      await tx.wait();
      
      setUserHistory(prev => [...prev, `Created airdrop: ${newAirdropData.name}`]);
      setTransactionStatus({ visible: true, status: "success", message: "Airdrop created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadData();
      setShowCreateModal(false);
      setNewAirdropData({ name: "", value: "", chain: "Ethereum", description: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected") 
        ? "Transaction rejected" 
        : "Creation failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreating(false); 
    }
  };

  const handleDecryptClick = async (airdrop: AirdropData) => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return;
      
      const businessData = await contractRead.getBusinessData(airdrop.id);
      if (businessData.isVerified) {
        setDecryptedData(Number(businessData.decryptedValue) || 0);
        setUserHistory(prev => [...prev, `Decrypted airdrop: ${airdrop.name} = ${businessData.decryptedValue}`]);
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        return;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(airdrop.id);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(airdrop.id, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption..." });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      const decryptedValue = Number(clearValue);
      
      setDecryptedData(decryptedValue);
      setUserHistory(prev => [...prev, `Decrypted airdrop: ${airdrop.name} = ${decryptedValue}`]);
      
      await loadData();
      
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        await loadData();
        return;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed: " + (e.message || "Unknown error") 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const filteredAirdrops = airdrops.filter(airdrop => {
    const matchesSearch = airdrop.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         airdrop.description.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesChain = filterChain === "all" || airdrop.chain === filterChain;
    return matchesSearch && matchesChain;
  });

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading Ghost Airdrop Pulse...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>Ghost Airdrop Pulse</h1>
          <p>FHE-Powered Airdrop Analytics</p>
        </div>
        
        <div className="header-actions">
          <button 
            onClick={handleCheckAvailable} 
            className="action-btn"
          >
            Check FHE Available
          </button>
          <button 
            onClick={() => setShowCreateModal(true)} 
            className="action-btn primary"
            disabled={!isConnected || !isInitialized}
          >
            + New Airdrop
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      <div className="dashboard">
        <div className="sidebar">
          <div className="stats-card">
            <h3>FHE Stats</h3>
            <div className="stat-item">
              <span>Total Airdrops</span>
              <strong>{stats.total}</strong>
            </div>
            <div className="stat-item">
              <span>Verified</span>
              <strong>{stats.verified}</strong>
            </div>
            <div className="stat-item">
              <span>Total Value</span>
              <strong>{stats.totalValue}</strong>
            </div>
            <div className="stat-item">
              <span>Avg Value</span>
              <strong>{stats.avgValue.toFixed(1)}</strong>
            </div>
          </div>
          
          <div className="history-card">
            <h3>User History</h3>
            <div className="history-list">
              {userHistory.slice(-5).map((item, index) => (
                <div key={index} className="history-item">
                  {item}
                </div>
              ))}
              {userHistory.length === 0 && (
                <p className="empty-history">No history yet</p>
              )}
            </div>
          </div>
        </div>
        
        <div className="main-content">
          <div className="search-bar">
            <input 
              type="text" 
              placeholder="Search airdrops..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="search-input"
            />
            <select 
              value={filterChain} 
              onChange={(e) => setFilterChain(e.target.value)}
              className="filter-select"
            >
              <option value="all">All Chains</option>
              <option value="Ethereum">Ethereum</option>
              <option value="Polygon">Polygon</option>
              <option value="Arbitrum">Arbitrum</option>
            </select>
            <button onClick={loadData} className="refresh-btn">
              {isRefreshing ? "Refreshing..." : "Refresh"}
            </button>
          </div>
          
          <div className="airdrops-grid">
            {filteredAirdrops.length === 0 ? (
              <div className="empty-state">
                <p>No airdrops found</p>
                <button 
                  onClick={() => setShowCreateModal(true)}
                  className="action-btn primary"
                  disabled={!isConnected}
                >
                  Create First Airdrop
                </button>
              </div>
            ) : (
              filteredAirdrops.map((airdrop) => (
                <div 
                  key={airdrop.id} 
                  className={`airdrop-card ${airdrop.isVerified ? 'verified' : ''}`}
                  onClick={() => setSelectedAirdrop(airdrop)}
                >
                  <div className="card-header">
                    <h3>{airdrop.name}</h3>
                    <span className={`status ${airdrop.isVerified ? 'verified' : 'encrypted'}`}>
                      {airdrop.isVerified ? '🔓 Verified' : '🔐 Encrypted'}
                    </span>
                  </div>
                  <p>{airdrop.description}</p>
                  <div className="card-details">
                    <div className="detail">
                      <span>Chain:</span>
                      <strong>{airdrop.chain}</strong>
                    </div>
                    <div className="detail">
                      <span>Value:</span>
                      <strong>
                        {airdrop.isVerified ? 
                          `${airdrop.decryptedValue}` : 
                          '🔒 Encrypted'
                        }
                      </strong>
                    </div>
                    <div className="detail">
                      <span>Creator:</span>
                      <strong>{airdrop.creator.substring(0, 6)}...{airdrop.creator.substring(38)}</strong>
                    </div>
                  </div>
                  <button 
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDecryptClick(airdrop);
                    }}
                    className={`decrypt-btn ${airdrop.isVerified ? 'verified' : ''}`}
                    disabled={!isConnected || isDecrypting || airdrop.isVerified}
                  >
                    {airdrop.isVerified ? '✅ Verified' : '🔓 Decrypt'}
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <div className="modal-overlay">
          <div className="modal">
            <div className="modal-header">
              <h2>Create New Airdrop</h2>
              <button onClick={() => setShowCreateModal(false)} className="close-btn">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="form-group">
                <label>Airdrop Name</label>
                <input 
                  type="text" 
                  value={newAirdropData.name}
                  onChange={(e) => setNewAirdropData({...newAirdropData, name: e.target.value})}
                  placeholder="Enter airdrop name"
                />
              </div>
              
              <div className="form-group">
                <label>Encrypted Value (Integer)</label>
                <input 
                  type="number" 
                  value={newAirdropData.value}
                  onChange={(e) => setNewAirdropData({...newAirdropData, value: e.target.value})}
                  placeholder="Enter integer value"
                />
                <small>Will be encrypted with FHE</small>
              </div>
              
              <div className="form-group">
                <label>Chain</label>
                <select 
                  value={newAirdropData.chain}
                  onChange={(e) => setNewAirdropData({...newAirdropData, chain: e.target.value})}
                >
                  <option value="Ethereum">Ethereum</option>
                  <option value="Polygon">Polygon</option>
                  <option value="Arbitrum">Arbitrum</option>
                </select>
              </div>
              
              <div className="form-group">
                <label>Description</label>
                <textarea 
                  value={newAirdropData.description}
                  onChange={(e) => setNewAirdropData({...newAirdropData, description: e.target.value})}
                  placeholder="Enter description"
                  rows={3}
                />
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setShowCreateModal(false)} className="cancel-btn">Cancel</button>
              <button 
                onClick={createAirdrop} 
                disabled={creating || !newAirdropData.name || !newAirdropData.value}
                className="submit-btn"
              >
                {creating ? "Creating..." : "Create Airdrop"}
              </button>
            </div>
          </div>
        </div>
      )}
      
      {selectedAirdrop && (
        <div className="modal-overlay" onClick={() => setSelectedAirdrop(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{selectedAirdrop.name}</h2>
              <button onClick={() => setSelectedAirdrop(null)} className="close-btn">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="detail-grid">
                <div className="detail-item">
                  <span>Chain</span>
                  <strong>{selectedAirdrop.chain}</strong>
                </div>
                <div className="detail-item">
                  <span>Created</span>
                  <strong>{new Date(selectedAirdrop.timestamp * 1000).toLocaleDateString()}</strong>
                </div>
                <div className="detail-item">
                  <span>Creator</span>
                  <strong>{selectedAirdrop.creator}</strong>
                </div>
                <div className="detail-item">
                  <span>Status</span>
                  <strong className={selectedAirdrop.isVerified ? 'verified' : 'encrypted'}>
                    {selectedAirdrop.isVerified ? 'Verified' : 'Encrypted'}
                  </strong>
                </div>
              </div>
              
              <div className="description">
                <h4>Description</h4>
                <p>{selectedAirdrop.description}</p>
              </div>
              
              <div className="value-section">
                <h4>Encrypted Value</h4>
                <div className="value-display">
                  {selectedAirdrop.isVerified ? (
                    <div className="decrypted-value">
                      <span>Decrypted Value:</span>
                      <strong>{selectedAirdrop.decryptedValue}</strong>
                    </div>
                  ) : decryptedData !== null ? (
                    <div className="decrypted-value">
                      <span>Locally Decrypted:</span>
                      <strong>{decryptedData}</strong>
                    </div>
                  ) : (
                    <div className="encrypted-value">
                      <span>Value is encrypted with FHE</span>
                      <button 
                        onClick={() => handleDecryptClick(selectedAirdrop)}
                        disabled={!isConnected || isDecrypting}
                        className="decrypt-btn"
                      >
                        {isDecrypting ? "Decrypting..." : "Decrypt with FHE"}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setSelectedAirdrop(null)} className="cancel-btn">Close</button>
            </div>
          </div>
        </div>
      )}
      
      {transactionStatus.visible && (
        <div className={`notification ${transactionStatus.status}`}>
          <div className="notification-content">
            {transactionStatus.status === "pending" && <div className="spinner"></div>}
            {transactionStatus.status === "success" && <div className="icon">✓</div>}
            {transactionStatus.status === "error" && <div className="icon">✗</div>}
            <span>{transactionStatus.message}</span>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;