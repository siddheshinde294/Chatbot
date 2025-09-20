import React, { useState, useRef, useEffect } from 'react';
import SendArrowIcon from './ui/SendArrowIcon'; // Assuming these components exist
import { Button } from './ui/button';
import { Input } from './ui/input';

interface Message {
  id: string;
  content: string;
  isUser: boolean;
  timestamp: Date;
}

// Helper function to parse message content (No changes made here)
const renderMessageContent = (content: string) => {
    const elements: React.ReactNode[] = [];
    const lines = content.split('\n');
    let listItems: string[] = [];

    const parseLineForBold = (line: string) => {
        return line.split(/(\*\*.*?\*\*)/g).map((part, index) => {
            if (part.startsWith('**') && part.endsWith('**')) {
                return <strong key={index}>{part.slice(2, -2)}</strong>;
            }
            return part;
        });
    };

    const flushList = () => {
        if (listItems.length > 0) {
            elements.push(
                <ul key={`list-${elements.length}`} className="list-disc list-inside space-y-1 my-2 pl-2">
                    {listItems.map((item, index) => (
                        <li key={index}>{parseLineForBold(item)}</li>
                    ))}
                </ul>
            );
            listItems = [];
        }
    };

    lines.forEach((line, index) => {
        const trimmedLine = line.trim();
        if (trimmedLine.startsWith('- ') || trimmedLine.startsWith('* ')) {
            listItems.push(trimmedLine.substring(2));
        } else {
            flushList();
            if (trimmedLine) {
                elements.push(<div key={index}>{parseLineForBold(line)}</div>);
            } else if (elements.length > 0 && index < lines.length - 1) {
                elements.push(<br key={index} />);
            }
        }
    });

    flushList();

    return elements;
};


export default function ChatInterface() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const [currentThreadId, setCurrentThreadId] = useState<number>(Math.floor(Math.random() * 10000));

  const scrollToBottom = () => {
    if (scrollAreaRef.current) {
      scrollAreaRef.current.scrollTop = scrollAreaRef.current.scrollHeight;
    }
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSendMessage = async () => {
    if (!inputValue.trim()) return;
    
    const userMessage = inputValue.trim();
    const newMessage: Message = {
      id: Date.now().toString(),
      content: userMessage,
      isUser: true,
      timestamp: new Date()
    };
    
    setMessages(prev => [...prev, newMessage]);
    setInputValue('');
    setIsLoading(true);
    setError(null);
    
    const requestThreadId = Math.floor(Math.random() * 100000);
    
    try {
      const response = await fetch('/api/agents/weatherAgent/stream', {
        method: 'POST',
        headers: {
          'x-mastra-dev-playground': 'true',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messages: [
            {
              role: "user",
              content: userMessage
            }
          ],
          runId: `weatherAgent-${Date.now()}`,
          maxRetries: 2,
          maxSteps: 5,
          temperature: 0.5,
          topP: 1,
          runtimeContext: {},
          threadId: requestThreadId,
          resourceId: "weatherAgent"
        })
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const aiMessageId = (Date.now() + 1).toString();
      const aiMessage: Message = {
        id: aiMessageId,
        content: '',
        isUser: false,
        timestamp: new Date()
      };
      
      setMessages(prev => [...prev, aiMessage]);
      setIsLoading(false);

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let accumulatedContent = '';

      if (reader) {
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            
            const chunk = decoder.decode(value, { stream: true });
            const lines = chunk.split('\n');
            
            for (let line of lines) {
              line = line.trim();
              if (!line) continue;
              
              try {
                if (line.match(/^0:".*"$/)) {
                  const textMatch = line.match(/^0:"(.*)"$/);
                  if (textMatch && textMatch[1]) {
                    const content = JSON.parse(`"${textMatch[1]}"`);
                    accumulatedContent += content;
                    
                    setMessages(prev => 
                      prev.map(msg => 
                        msg.id === aiMessageId 
                          ? { ...msg, content: accumulatedContent }
                          : msg
                      )
                    );
                  }
                }
                else if (line.includes(':{"') || line.includes(':{')) {
                  continue;
                } else if (line.startsWith('{')) {
                  const parsed = JSON.parse(line);
                  let content = parsed.message || parsed.content || parsed.text || '';
                  if (content) {
                    accumulatedContent += content;
                    setMessages(prev => 
                      prev.map(msg => 
                        msg.id === aiMessageId 
                          ? { ...msg, content: accumulatedContent }
                          : msg
                      )
                    );
                  }
                }
              } catch (parseError) {
                if (line && !line.includes(':') && line.length > 0) {
                  accumulatedContent += line + ' ';
                  setMessages(prev => 
                    prev.map(msg => 
                      msg.id === aiMessageId 
                        ? { ...msg, content: accumulatedContent.trim() }
                        : msg
                    )
                  );
                }
              }
            }
          }
        } finally {
          reader.releaseLock();
        }
        
        if (!accumulatedContent.trim()) {
          setMessages(prev => 
            prev.map(msg => 
              msg.id === aiMessageId 
                ? { ...msg, content: 'Weather agent responded, but no content was received.' }
                : msg
            )
          );
        }
      } else {
        const responseText = await response.text();
        setMessages(prev => 
          prev.map(msg => 
            msg.id === aiMessageId 
              ? { ...msg, content: responseText || 'No response received' }
              : msg
          )
        );
      }
      
    } catch (err) {
      setIsLoading(false);
      console.error('API Error:', err);
      setMessages(prev => prev.filter(msg => !(!msg.isUser && msg.content === '')));
      setError('Failed to get response. Please try again.');
      setTimeout(() => setError(null), 5000);
    }
  };

  return (
    <div
      className="absolute bg-white flex flex-col shadow-lg rounded-lg overflow-hidden"
      style={{
        top: '95px',
        left: '396px',
        width: '723px',
        height: '631px',
      }}
    >
      {/* Chat Messages Area */}
      <div className="flex-1 overflow-hidden relative">
        <div 
          ref={scrollAreaRef}
          className="h-full overflow-y-auto px-4 pt-4 chat-scrollbar"
        >
          <div className="max-w-4xl mx-auto space-y-4 pb-4 px-2 md:px-0">
            {messages.map((message) => (
              <div
                key={message.id}
                className={`flex ${message.isUser ? 'justify-end' : 'justify-start'} max-w-full`}
              >
                <div
                  className={`max-w-[520px] w-auto rounded-xl px-3 md:px-4 py-3 message-bubble ${
                    message.isUser
                      ? 'bg-neutral-100 rounded-tr-sm ml-auto'
                      : 'bg-white border border-neutral-200 rounded-tl-sm mr-auto'
                  }`}
                >
                  <div className="whitespace-pre-wrap">
                    {renderMessageContent(message.content)}
                  </div>
                </div>
              </div>
            ))}
            
            {isLoading && (
              <div className="flex justify-start">
                <div className="bg-neutral-100 rounded-xl px-4 py-3 max-w-[520px]">
                  <div className="flex items-center space-x-2">
                    <div className="flex space-x-1">
                      <div className="w-2 h-2 bg-neutral-400 rounded-full animate-bounce"></div>
                      <div className="w-2 h-2 bg-neutral-400 rounded-full animate-bounce" style={{ animationDelay: '0.1s' }}></div>
                      <div className="w-2 h-2 bg-neutral-400 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></div>
                    </div>
                    <span className="text-neutral-600">Thinking...</span>
                  </div>
                </div>
              </div>
            )}
            
            {error && (
              <div className="flex justify-center">
                <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 max-w-[520px]">
                  <p className="text-red-600">{error}</p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Input Area */}
      <div className="p-4 border-t border-neutral-200 bg-white">
        <div className="flex justify-center items-center">
          <div
            className="bg-white border border-neutral-200 rounded-2xl p-3 flex flex-col gap-2 items-center"
            style={{
              width: '720px',
              height: '112px',
            }}
          >
            {/* Area where text is written */}
            <div
              className="flex items-center"
              style={{ width: '696px', height: '40px' }}
            >
              <div className="w-full relative">
                <Input
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  onKeyPress={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleSendMessage();
                      }
                  }}
                  placeholder="Type your message..."
                  // --- CHANGED: Adjusted padding from pl-6 to pl-3 ---
                  className="w-full h-full border-0 bg-transparent resize-none focus-visible:ring-0 py-2 pl-3"
                  style={{outline: 'none'}}
                />
                {/* --- REMOVED: Vertical bar ('|') element --- */}
              </div>
            </div>

            {/* Area where send button is present */}
            <div
              className="flex justify-end items-center"
              style={{ width: '696px', height: '40px' }}
            >
              <Button
                onClick={handleSendMessage}
                disabled={!inputValue.trim() || isLoading}
                className="bg-neutral-950 hover:bg-neutral-800 text-white rounded-xl w-10 h-10 flex-shrink-0 flex items-center justify-center disabled:opacity-50"
              >
                <SendArrowIcon className="w-6 h-6" />
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}