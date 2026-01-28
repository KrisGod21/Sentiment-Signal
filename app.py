from flask import Flask, request, jsonify
from flask_cors import CORS
import pandas as pd
import numpy as np
from datetime import datetime
import sys
import traceback

# Import functions from the existing ML model
from havanagila import (
    load_models, 
    get_sentiment_score, 
    fetch_historical_news, 
    calculate_daily_sentiment, 
    generate_backtest
)

app = Flask(__name__)
CORS(app)  # Enable CORS for frontend communication

# Global variables for models
finbert = None
roberta = None
models_loaded = False

def safe_float(value):
    """Safely convert any value to Python float"""
    if isinstance(value, (pd.Series, np.ndarray)):
        if len(value) == 1:
            return float(value.iloc[0] if isinstance(value, pd.Series) else value[0])
        return float(value.values[0] if isinstance(value, pd.Series) else value[0])
    return float(value)

def safe_list(series_or_df):
    """Safely convert Series or DataFrame column to Python list"""
    if isinstance(series_or_df, pd.DataFrame):
        # If it's a DataFrame with one column, get that column
        if len(series_or_df.columns) == 1:
            return series_or_df.iloc[:, 0].tolist()
        return series_or_df.values.flatten().tolist()
    elif isinstance(series_or_df, pd.Series):
        return series_or_df.tolist()
    elif isinstance(series_or_df, np.ndarray):
        return series_or_df.flatten().tolist()
    return list(series_or_df)

def initialize_models():
    """Initialize ML models on server startup"""
    global finbert, roberta, models_loaded
    print("🚀 Initializing sentiment analysis models...")
    try:
        finbert, roberta = load_models()
        if finbert and roberta:
            models_loaded = True
            print("✅ Models loaded successfully!")
        else:
            print("❌ Failed to load models")
    except Exception as e:
        print(f"❌ Error loading models: {e}")
        traceback.print_exc()

@app.route('/api/health', methods=['GET'])
def health_check():
    """Health check endpoint"""
    return jsonify({
        'status': 'healthy',
        'models_loaded': models_loaded,
        'timestamp': datetime.now().isoformat()
    })

@app.route('/api/analyze', methods=['POST'])
def analyze_stock():
    """
    Main analysis endpoint
    Expected JSON: {"ticker": "TCS.NS", "days": 90}
    """
    try:
        # Check if models are loaded
        if not models_loaded:
            return jsonify({
                'error': 'Models not loaded yet. Please wait and try again.',
                'status': 'loading'
            }), 503

        # Parse request
        data = request.get_json()
        ticker = data.get('ticker', 'TCS.NS').strip().upper()
        days = int(data.get('days', 90))

        # Validate inputs
        if not ticker:
            return jsonify({'error': 'Ticker is required'}), 400
        
        if days < 7 or days > 365:
            return jsonify({'error': 'Days must be between 7 and 365'}), 400

        print(f"\n📊 Analyzing {ticker} for {days} days...")

        # Step 1: Fetch historical news
        news_items = fetch_historical_news(ticker, days)
        
        if not news_items:
            return jsonify({
                'error': f'No news found for {ticker}. Please check the ticker symbol.',
                'ticker': ticker
            }), 404

        # Step 2: Calculate daily sentiment
        daily_sentiment, scored_news = calculate_daily_sentiment(news_items)

        # Step 3: Generate backtest
        backtest_data = generate_backtest(ticker, daily_sentiment, days)

        if backtest_data.empty:
            return jsonify({
                'error': f'No price data available for {ticker}',
                'ticker': ticker
            }), 404

        # Debug: Print column info
        print(f"Backtest columns: {backtest_data.columns.tolist()}")
        print(f"Backtest shape: {backtest_data.shape}")
        
        # Handle potential multi-index columns from yfinance
        if isinstance(backtest_data.columns, pd.MultiIndex):
            backtest_data.columns = backtest_data.columns.get_level_values(0)
        
        # Step 4: Calculate metrics with safe conversion
        strategy_col = backtest_data['Strategy']
        buyhold_col = backtest_data['BuyHold']
        close_col = backtest_data['Close']
        sentiment_col = backtest_data['sentiment']
        
        strategy_final = safe_float(strategy_col.iloc[-1])
        buyhold_final = safe_float(buyhold_col.iloc[-1])
        initial_capital = 100000

        strategy_return = ((strategy_final - initial_capital) / initial_capital) * 100
        buyhold_return = ((buyhold_final - initial_capital) / initial_capital) * 100
        alpha = strategy_return - buyhold_return

        # Calculate win rate
        buy_signals = backtest_data[backtest_data['Signal'] == 'Buy'].copy()
        sell_signals = backtest_data[backtest_data['Signal'] == 'Sell'].copy()
        total_trades = len(buy_signals)
        
        # Calculate max drawdown
        portfolio_values = np.array(safe_list(strategy_col))
        running_max = np.maximum.accumulate(portfolio_values)
        drawdown = (portfolio_values - running_max) / running_max
        max_drawdown = float(np.min(drawdown) * 100)

        # Get overall sentiment
        avg_sentiment = float(scored_news['sentiment'].mean())
        
        # Determine signal
        if avg_sentiment > 0.15:
            signal = 'BUY'
            signal_color = 'green'
        elif avg_sentiment < -0.15:
            signal = 'SELL'
            signal_color = 'red'
        else:
            signal = 'HOLD'
            signal_color = 'amber'

        # Get top positive and negative news
        top_positive = scored_news.nlargest(5, 'sentiment').to_dict('records')
        top_negative = scored_news.nsmallest(5, 'sentiment').to_dict('records')

        # Prepare chart data with safe conversion
        dates_list = [d.strftime('%Y-%m-%d') for d in backtest_data.index]
        prices_list = safe_list(close_col)
        sentiment_list = safe_list(sentiment_col)
        strategy_list = safe_list(strategy_col)
        buyhold_list = safe_list(buyhold_col)
        
        # Prepare buy/sell signals with safe conversion
        buy_signals_data = []
        for i, (d, row) in enumerate(buy_signals.iterrows()):
            val = safe_float(row['Strategy'])
            buy_signals_data.append({'date': d.strftime('%Y-%m-%d'), 'value': val})
        
        sell_signals_data = []
        for i, (d, row) in enumerate(sell_signals.iterrows()):
            val = safe_float(row['Strategy'])
            sell_signals_data.append({'date': d.strftime('%Y-%m-%d'), 'value': val})

        chart_data = {
            'dates': dates_list,
            'prices': prices_list,
            'sentiment': sentiment_list,
            'strategy_value': strategy_list,
            'buyhold_value': buyhold_list,
            'buy_signals': buy_signals_data,
            'sell_signals': sell_signals_data
        }

        # Prepare response
        response = {
            'ticker': ticker,
            'days': days,
            'timestamp': datetime.now().isoformat(),
            'sentiment': {
                'score': round(avg_sentiment, 3),
                'signal': signal,
                'signal_color': signal_color,
                'confidence': min(100, len(scored_news) * 2),
                'article_count': len(scored_news),
                'positive_count': int(len(scored_news[scored_news['sentiment'] > 0.1])),
                'negative_count': int(len(scored_news[scored_news['sentiment'] < -0.1])),
                'neutral_count': int(len(scored_news[abs(scored_news['sentiment']) <= 0.1]))
            },
            'backtest': {
                'strategy_return': round(strategy_return, 2),
                'buyhold_return': round(buyhold_return, 2),
                'alpha': round(alpha, 2),
                'final_portfolio_value': round(strategy_final, 2),
                'max_drawdown': round(max_drawdown, 2),
                'total_trades': total_trades,
                'buy_count': len(buy_signals),
                'sell_count': len(sell_signals)
            },
            'news': {
                'top_positive': [
                    {
                        'date': str(item['date']),
                        'title': str(item['title']),
                        'source': str(item['source']),
                        'sentiment': round(safe_float(item['sentiment']), 3)
                    }
                    for item in top_positive
                ],
                'top_negative': [
                    {
                        'date': str(item['date']),
                        'title': str(item['title']),
                        'source': str(item['source']),
                        'sentiment': round(safe_float(item['sentiment']), 3)
                    }
                    for item in top_negative
                ]
            },
            'chart_data': chart_data,
            'strategy_summary': generate_strategy_summary(signal, avg_sentiment, total_trades, alpha)
        }

        print(f"✅ Analysis complete for {ticker}")
        return jsonify(response)

    except Exception as e:
        print(f"❌ Error during analysis: {e}")
        traceback.print_exc()
        return jsonify({
            'error': f'Internal server error: {str(e)}',
            'type': type(e).__name__
        }), 500

def generate_strategy_summary(signal, sentiment_score, trades, alpha):
    """Generate plain-English strategy summary"""
    if signal == 'BUY':
        sentiment_desc = "strong positive"
        action = "upward price movement"
    elif signal == 'SELL':
        sentiment_desc = "strong negative"
        action = "downward price movement"
    else:
        sentiment_desc = "neutral"
        action = "sideways price movement"
    
    alpha_desc = "outperformed" if alpha > 0 else "underperformed"
    
    return (
        f"{sentiment_desc.capitalize()} sentiment detected (score: {sentiment_score:+.3f}). "
        f"Historical analysis shows this pattern typically leads to {action}. "
        f"The AI strategy generated {trades} trades and {alpha_desc} buy-and-hold by {abs(alpha):.2f}%."
    )

if __name__ == '__main__':
    # Initialize models before starting server
    initialize_models()
    
    print("\n" + "="*70)
    print("🚀 SentimentSignal API Server")
    print("="*70)
    print("📍 Server running at: http://localhost:5000")
    print("📊 API Endpoints:")
    print("   GET  /api/health  - Health check")
    print("   POST /api/analyze - Analyze stock sentiment")
    print("="*70 + "\n")
    
    app.run(debug=True, host='0.0.0.0', port=5000)
