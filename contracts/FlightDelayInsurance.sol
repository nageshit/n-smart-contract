pragma solidity ^0.8.20;

contract FlightDelayInsurance {
    
    struct Policy {
        address policyHolder;
        string flightNumber;
        uint256 premium;
        uint256 payout;
        bool isActive;
        bool claimPaid;
    }
    
    mapping(uint256 => Policy) public policies;
    uint256 public policyCounter = 0;
    address public owner;
    uint256 public totalFunds;
    
    event PolicyCreated(uint256 indexed policyId, address indexed holder, string flight, uint256 premium, uint256 payout);
    event ClaimPaid(uint256 indexed policyId, address indexed recipient, uint256 amount);
    event PolicyCancelled(uint256 indexed policyId);
    
    constructor() {
        owner = msg.sender;
    }
    
    function buyPolicy(string memory flightNumber, uint256 payoutAmount) public payable {
        require(msg.value > 0, "Premium must be greater than 0");
        require(payoutAmount > msg.value, "Payout must exceed premium");
        
        policies[policyCounter] = Policy({
            policyHolder: msg.sender,
            flightNumber: flightNumber,
            premium: msg.value,
            payout: payoutAmount,
            isActive: true,
            claimPaid: false
        });
        
        totalFunds += msg.value;
        
        emit PolicyCreated(policyCounter, msg.sender, flightNumber, msg.value, payoutAmount);
        policyCounter++;
    }
    
    function submitFlightDelay(uint256 policyId, bool isDelayed) public {
        require(msg.sender == owner, "Only owner can submit delays");
        require(policyId < policyCounter, "Policy does not exist");
        
        Policy storage policy = policies[policyId];
        require(policy.isActive, "Policy is not active");
        require(!policy.claimPaid, "Claim already paid");
        
        if (isDelayed) {
            policy.claimPaid = true;
            policy.isActive = false;
            
            (bool success, ) = payable(policy.policyHolder).call{
                value: policy.payout
            }("");
            require(success, "Payment failed");
            
            totalFunds -= policy.payout;
            
            emit ClaimPaid(policyId, policy.policyHolder, policy.payout);
        }
    }
    
    function cancelPolicy(uint256 policyId) public {
        require(policyId < policyCounter, "Policy does not exist");
        
        Policy storage policy = policies[policyId];
        require(policy.policyHolder == msg.sender, "Only policy holder can cancel");
        require(policy.isActive, "Policy is not active");
        require(!policy.claimPaid, "Cannot cancel paid claim");
        
        policy.isActive = false;
        
        (bool success, ) = payable(policy.policyHolder).call{
            value: policy.premium
        }("");
        require(success, "Refund failed");
        
        totalFunds -= policy.premium;
        
        emit PolicyCancelled(policyId);
    }
    
    function getPolicy(uint256 policyId) public view returns (
        address holder,
        string memory flight,
        uint256 premium,
        uint256 payout,
        bool active,
        bool paid
    ) {
        require(policyId < policyCounter, "Policy does not exist");
        Policy storage p = policies[policyId];
        return (p.policyHolder, p.flightNumber, p.premium, p.payout, p.isActive, p.claimPaid);
    }
    
    function getContractBalance() public view returns (uint256) {
        return address(this).balance;
    }
}