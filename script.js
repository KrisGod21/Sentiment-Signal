// ===== CONFIGURATION =====
const API_BASE_URL = 'http://localhost:5000/api';

// ===== STATE =====
let currentTicker = '';
let currentDays = 90;
let currentData = null;
let sentimentChart = null;
let currentDriversView = 'positive';

// ===== DOM ELEMENTS =====
const stockSearch = document.getElementById('stockSearch');
const analyzeBtn = document.getElementById('analyzeBtn');
const welcomeState = document.getElementById('welcomeState');
const loadingState = document.getElementById('loadingState');
const resultsGrid = document.getElementById('resultsGrid');
const apiStatus = document.getElementById('apiStatus');

// ===== INITIALIZATION =====
document.addEventListener('DOMContentLoaded', () => {
    initializeEventListeners();
    checkAPIHealth();

    // Check API health every 30 seconds
    setInterval(checkAPIHealth, 30000);
});

// ===== EVENT LISTENERS =====
function initializeEventListeners() {
    // Analyze button
    analyzeBtn.addEventListener('click', handleAnalyze);

    // Enter key on search
    stockSearch.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') handleAnalyze();
    });

    // Time range buttons
    document.querySelectorAll('.time-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            document.querySelectorAll('.time-btn').forEach(b => b.classList.remove('active'));
            e.target.classList.add('active');
            currentDays = parseInt(e.target.dataset.days);

            // Re-analyze if we have a current ticker
            if (currentTicker) {
                handleAnalyze();
            }
        });
    });

    // Driver tabs
    document.querySelectorAll('.driver-tab').forEach(tab => {
        tab.addEventListener('click', (e) => {
            document.querySelectorAll('.driver-tab').forEach(t => t.classList.remove('active'));
            e.target.classList.add('active');
            currentDriversView = e.target.dataset.type;

            if (currentData) {
                updateDriversPanel(currentData.news);
            }
        });
    });

    // Sidebar navigation
    document.querySelectorAll('.nav-item').forEach(item => {
        item.addEventListener('click', (e) => {
            e.preventDefault();
            const page = e.currentTarget.dataset.page;

            // Remove active from all
            document.querySelectorAll('.nav-item').forEach(nav => nav.classList.remove('active'));
            // Add active to clicked
            e.currentTarget.classList.add('active');

            // Handle navigation
            if (page === 'about') {
                showAbout();
            } else {
                showDashboard();
            }
        });
    });
}

// ===== NAVIGATION FUNCTIONS =====
function showAbout() {
    const welcomeState = document.getElementById('welcomeState');
    const aboutSection = document.getElementById('aboutSection');
    const resultsGrid = document.getElementById('resultsGrid');
    const loadingState = document.getElementById('loadingState');

    welcomeState.classList.add('hidden');
    resultsGrid.classList.add('hidden');
    loadingState.classList.add('hidden');
    aboutSection.classList.remove('hidden');
}

function showDashboard() {
    const welcomeState = document.getElementById('welcomeState');
    const aboutSection = document.getElementById('aboutSection');
    const resultsGrid = document.getElementById('resultsGrid');

    aboutSection.classList.add('hidden');

    // Show results if we have data, otherwise show welcome
    if (currentData) {
        resultsGrid.classList.remove('hidden');
    } else {
        welcomeState.classList.remove('hidden');
    }

    // Update active nav
    document.querySelectorAll('.nav-item').forEach(nav => nav.classList.remove('active'));
    document.querySelector('.nav-item[data-page="dashboard"]').classList.add('active');
}

// Make navigation functions available globally
window.showAbout = showAbout;
window.showDashboard = showDashboard;

// ===== API FUNCTIONS =====
async function checkAPIHealth() {
    try {
        const response = await fetch(`${API_BASE_URL}/health`);
        const data = await response.json();

        if (data.models_loaded) {
            apiStatus.style.background = 'var(--neon-green)';
            apiStatus.parentElement.querySelector('.status-text').textContent = 'API Ready';
        } else {
            apiStatus.style.background = 'var(--neon-amber)';
            apiStatus.parentElement.querySelector('.status-text').textContent = 'Loading Models...';
        }
    } catch (error) {
        apiStatus.style.background = 'var(--neon-red)';
        apiStatus.parentElement.querySelector('.status-text').textContent = 'API Offline';
        console.error('API health check failed:', error);
    }
}

async function analyzeStock(ticker, days) {
    const response = await fetch(`${API_BASE_URL}/analyze`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ticker, days })
    });

    if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Analysis failed');
    }

    return await response.json();
}

// ===== MAIN ANALYSIS HANDLER =====
async function handleAnalyze() {
    const ticker = stockSearch.value.trim().toUpperCase();

    if (!ticker) {
        alert('Please enter a stock ticker');
        return;
    }

    currentTicker = ticker;

    // Show loading state
    welcomeState.classList.add('hidden');
    resultsGrid.classList.add('hidden');
    loadingState.classList.remove('hidden');
    analyzeBtn.disabled = true;

    try {
        const data = await analyzeStock(ticker, currentDays);
        currentData = data;

        // Update UI with results
        updateUI(data);

        // Show results
        loadingState.classList.add('hidden');
        resultsGrid.classList.remove('hidden');

    } catch (error) {
        console.error('Analysis error:', error);
        alert(`Error: ${error.message}`);

        // Show welcome state again
        loadingState.classList.add('hidden');
        welcomeState.classList.remove('hidden');
    } finally {
        analyzeBtn.disabled = false;
    }
}

// ===== UI UPDATE FUNCTIONS =====
function updateUI(data) {
    updateStockHeader(data);
    updateSentimentCard(data.sentiment);
    updateChart(data.chart_data, data.ticker);
    updateDriversPanel(data.news);
    updateBacktestCard(data.backtest);
    updateSummaryCard(data.strategy_summary);
}

function updateStockHeader(data) {
    document.getElementById('stockTicker').textContent = data.ticker;
    const timestamp = new Date(data.timestamp).toLocaleString();
    document.getElementById('stockTimestamp').textContent = `Last updated: ${timestamp}`;
}

function updateSentimentCard(sentiment) {
    // Update sentiment score and meter
    const score = sentiment.score;
    document.getElementById('sentimentScore').textContent = score.toFixed(2);

    // Update meter fill (map -1 to 1 range to 0 to 251.2 stroke-dashoffset)
    const meterFill = document.getElementById('meterFill');
    const offset = 125.6 - (score * 125.6); // Center is 125.6, full positive is 0, full negative is 251.2
    meterFill.style.strokeDashoffset = offset;

    // Update meter color
    if (score > 0.15) {
        meterFill.style.stroke = 'var(--neon-green)';
    } else if (score < -0.15) {
        meterFill.style.stroke = 'var(--neon-red)';
    } else {
        meterFill.style.stroke = 'var(--neon-amber)';
    }

    // Update badge
    const badge = document.getElementById('sentimentBadge');
    badge.textContent = sentiment.signal;
    badge.className = 'sentiment-badge';

    if (sentiment.signal === 'BUY') {
        badge.classList.add('badge-buy');
    } else if (sentiment.signal === 'SELL') {
        badge.classList.add('badge-sell');
    } else {
        badge.classList.add('badge-hold');
    }

    // Update stats
    document.getElementById('articleCount').textContent = sentiment.article_count;
    document.getElementById('positiveCount').textContent = sentiment.positive_count;
    document.getElementById('negativeCount').textContent = sentiment.negative_count;
    document.getElementById('neutralCount').textContent = sentiment.neutral_count;

    // Update signal description
    const signalDesc = document.getElementById('signalDescription');
    if (signalDesc) {
        if (sentiment.signal === 'BUY') {
            signalDesc.textContent = 'Strong bullish sentiment detected. Consider buying opportunities.';
        } else if (sentiment.signal === 'SELL') {
            signalDesc.textContent = 'Strong bearish sentiment detected. Consider selling or avoiding.';
        } else {
            signalDesc.textContent = 'Market sentiment is neutral. Wait for clearer signals.';
        }
    }
}

function updateChart(chartData, ticker) {
    const ctx = document.getElementById('sentimentChart').getContext('2d');

    // Destroy existing chart
    if (sentimentChart) {
        sentimentChart.destroy();
    }

    // Create new chart
    sentimentChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: chartData.dates,
            datasets: [
                {
                    label: 'Stock Price',
                    data: chartData.prices,
                    borderColor: '#00d4ff',
                    backgroundColor: 'rgba(0, 212, 255, 0.1)',
                    borderWidth: 2,
                    yAxisID: 'y',
                    tension: 0.4,
                    fill: true
                },
                {
                    label: 'Sentiment Score',
                    data: chartData.sentiment,
                    borderColor: '#00ff88',
                    backgroundColor: 'rgba(0, 255, 136, 0.1)',
                    borderWidth: 2,
                    yAxisID: 'y1',
                    tension: 0.4,
                    fill: true
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: {
                mode: 'index',
                intersect: false,
            },
            plugins: {
                legend: {
                    display: true,
                    position: 'top',
                    labels: {
                        color: '#ffffff',
                        font: {
                            family: 'Inter',
                            size: 12
                        }
                    }
                },
                tooltip: {
                    backgroundColor: 'rgba(26, 31, 58, 0.9)',
                    titleColor: '#ffffff',
                    bodyColor: '#a0a8c0',
                    borderColor: 'rgba(255, 255, 255, 0.1)',
                    borderWidth: 1,
                    padding: 12,
                    displayColors: true,
                    callbacks: {
                        label: function (context) {
                            let label = context.dataset.label || '';
                            if (label) {
                                label += ': ';
                            }
                            if (context.parsed.y !== null) {
                                if (context.datasetIndex === 0) {
                                    label += '₹' + context.parsed.y.toFixed(2);
                                } else {
                                    label += context.parsed.y.toFixed(3);
                                }
                            }
                            return label;
                        }
                    }
                }
            },
            scales: {
                x: {
                    grid: {
                        color: 'rgba(255, 255, 255, 0.05)',
                        drawBorder: false
                    },
                    ticks: {
                        color: '#a0a8c0',
                        font: {
                            family: 'Inter',
                            size: 11
                        },
                        maxRotation: 45,
                        minRotation: 45
                    }
                },
                y: {
                    type: 'linear',
                    display: true,
                    position: 'left',
                    title: {
                        display: true,
                        text: 'Price (₹)',
                        color: '#00d4ff',
                        font: {
                            family: 'Inter',
                            size: 12,
                            weight: 600
                        }
                    },
                    grid: {
                        color: 'rgba(255, 255, 255, 0.05)',
                        drawBorder: false
                    },
                    ticks: {
                        color: '#a0a8c0',
                        font: {
                            family: 'Inter',
                            size: 11
                        }
                    }
                },
                y1: {
                    type: 'linear',
                    display: true,
                    position: 'right',
                    title: {
                        display: true,
                        text: 'Sentiment',
                        color: '#00ff88',
                        font: {
                            family: 'Inter',
                            size: 12,
                            weight: 600
                        }
                    },
                    grid: {
                        drawOnChartArea: false,
                        drawBorder: false
                    },
                    ticks: {
                        color: '#a0a8c0',
                        font: {
                            family: 'Inter',
                            size: 11
                        }
                    }
                }
            }
        },
        plugins: [{
            afterDatasetsDraw: function (chart) {
                const ctx = chart.ctx;

                // Draw buy signals
                chartData.buy_signals.forEach(signal => {
                    const index = chartData.dates.indexOf(signal.date);
                    if (index !== -1) {
                        const meta = chart.getDatasetMeta(0);
                        const point = meta.data[index];

                        ctx.save();
                        ctx.fillStyle = '#00ff88';
                        ctx.beginPath();
                        ctx.moveTo(point.x, point.y - 10);
                        ctx.lineTo(point.x - 6, point.y - 20);
                        ctx.lineTo(point.x + 6, point.y - 20);
                        ctx.closePath();
                        ctx.fill();
                        ctx.restore();
                    }
                });

                // Draw sell signals
                chartData.sell_signals.forEach(signal => {
                    const index = chartData.dates.indexOf(signal.date);
                    if (index !== -1) {
                        const meta = chart.getDatasetMeta(0);
                        const point = meta.data[index];

                        ctx.save();
                        ctx.fillStyle = '#ff4444';
                        ctx.beginPath();
                        ctx.moveTo(point.x, point.y + 10);
                        ctx.lineTo(point.x - 6, point.y + 20);
                        ctx.lineTo(point.x + 6, point.y + 20);
                        ctx.closePath();
                        ctx.fill();
                        ctx.restore();
                    }
                });
            }
        }]
    });
}

function updateDriversPanel(news) {
    const driversContent = document.getElementById('driversContent');
    const newsItems = currentDriversView === 'positive' ? news.top_positive : news.top_negative;

    driversContent.innerHTML = newsItems.map(item => `
        <div class="news-item ${item.sentiment < 0 ? 'negative' : ''}">
            <div class="news-header">
                <span class="news-source">${item.source}</span>
                <span class="news-date">${item.date}</span>
            </div>
            <div class="news-title">${item.title}</div>
            <div class="news-sentiment">
                <span class="sentiment-icon">${item.sentiment > 0 ? '📈' : '📉'}</span>
                <span class="sentiment-value ${item.sentiment > 0 ? 'positive' : 'negative'}">
                    ${item.sentiment > 0 ? '+' : ''}${item.sentiment.toFixed(3)}
                </span>
            </div>
        </div>
    `).join('');
}

function updateBacktestCard(backtest) {
    // Strategy return
    const strategyReturn = document.getElementById('strategyReturn');
    strategyReturn.textContent = `${backtest.strategy_return > 0 ? '+' : ''}${backtest.strategy_return.toFixed(2)}%`;
    strategyReturn.className = 'strategy-return';
    strategyReturn.classList.add(backtest.strategy_return >= 0 ? 'positive' : 'negative');

    // Buy & Hold return
    const buyholdReturn = document.getElementById('buyholdReturn');
    buyholdReturn.textContent = `${backtest.buyhold_return > 0 ? '+' : ''}${backtest.buyhold_return.toFixed(2)}%`;
    buyholdReturn.className = 'strategy-return';
    buyholdReturn.classList.add(backtest.buyhold_return >= 0 ? 'positive' : 'negative');

    // Values
    document.getElementById('strategyValue').textContent = `₹${backtest.final_portfolio_value.toLocaleString('en-IN')}`;
    document.getElementById('totalTrades').textContent = backtest.total_trades;

    const buyholdValue = 100000 * (1 + backtest.buyhold_return / 100);
    document.getElementById('buyholdValue').textContent = `₹${buyholdValue.toLocaleString('en-IN')}`;
    document.getElementById('maxDrawdown').textContent = `${backtest.max_drawdown.toFixed(2)}%`;

    // Alpha
    const alphaValue = document.getElementById('alphaValue');
    alphaValue.textContent = `${backtest.alpha > 0 ? '+' : ''}${backtest.alpha.toFixed(2)}%`;
    alphaValue.style.color = backtest.alpha >= 0 ? 'var(--neon-green)' : 'var(--neon-red)';
}

function updateSummaryCard(summary) {
    document.getElementById('strategySummary').textContent = summary;
}

// ===== QUICK ANALYZE =====
function quickAnalyze(ticker) {
    stockSearch.value = ticker;
    handleAnalyze();
}

// Make quickAnalyze available globally
window.quickAnalyze = quickAnalyze;
