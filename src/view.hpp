#pragma once
#include "chat.hpp"
#include <memory>

namespace yc {
QImage channelIcon(Source *source, Images *images, int size);
QJsonArray moderationActions(const Config &cfg);
class ChatView : public QAbstractScrollArea {
    Q_OBJECT
  public:
    ChatView(Hub *hub, QWidget *parent = nullptr);
    Hub *hub;
    QList<QPointer<Source>> emoteSources;
    const Span *emoteFor(Source *source, const QString &code) const;
    QHash<QString, Span> emoteCatalog(Source *source) const;
    QVector<Message> messages;
    QVector<int> heights, offsets;
    QVector<QColor> highlightColors;
    QHash<qint64, bool> rowStripes;
    QHash<qint64, QSharedPointer<QTextDocument>> documents;
    QHash<qint64, qint64> documentUse;
    qint64 documentClock = 0;

    struct Details {
        int nameStart = 0, nameEnd = 0, replyEnd = 0;
        QHash<int, QString> imageCodes;
        QHash<int, QPair<QString, QStringList>> emoteImages;
        struct ChatEmote { int position; QStringList urls; };
        QVector<ChatEmote> chatEmotes;
        QHash<int, QPair<QString, QStringList>> badgeImages;
        QHash<int, QPair<QString, QStringList>> channelImages;
        struct Mention { int start = 0, end = 0; QString name, uid; };
        QVector<Mention> mentions;
        QSet<QString> urls;
        QHash<QString, QSize> imageSizes;
        QHash<QString, qint64> imageKeys;
    };

    QHash<qint64, Details> details;
    bool follow = true, mixed = false, threadMode = false, moderationMode = false;
    QHash<QString, bool> moderationSources;
    bool hoverInside = false, previewHolding = false, hoverSuspended = false, hoverResumeFollow = false;
    int messageCap = 2000;
    QString query;
    QPushButton *latest;
    QLabel *pauseIndicator;
    QTimer resizeTimer;
    QTimer autoScrollTimer;
    QElapsedTimer autoScrollClock;
    QPoint autoScrollAnchor;
    bool autoScrolling = false, suppressContextMenu = false;
    qreal autoScrollRemainder = 0, wheelRemainder = 0;
    QPoint pressPoint;
    QFrame *emoteTooltip = nullptr;
    QLabel *emotePreview = nullptr, *emoteTooltipName = nullptr, *emoteTooltipProvider = nullptr;
    QStringList tooltipUrls;
    QSize tooltipImageSize{112, 112};
    QPointer<Source> streamPreviewSource;
    QPoint streamPreviewGlobal;
    qint64 tooltipMessage = 0;
    int tooltipPosition = -1;
    QPair<int, int> selectionStart{-1, 0}, selectionEnd{-1, 0};
    bool dragging = false;
    qint64 synthetic = -1;
    int layoutWidth = 0;
    QStringList ownNames;
    void setMessages(QVector<Message> list);
    void append(Message message);
    void trim();
    void invalidate();
    void rebuildOffsets();
    void reflow();
    void refreshHighlights();
    int estimate(const Message &message) const;
    int rowAt(int y) const;
    QPair<int, int> positionAt(QPoint point);
    bool showEmoteTooltip(QPoint point, QPoint global);
    void showChannelTooltip(Source *source, QPoint global);
    bool showStreamTooltip(Source *source, QPoint global);
    void showImageTooltip(const QString &name, const QString &kind, const QString &provider,
                          const QImage &image, QPoint global, QSize previewSize = QSize(112, 112));
    Details::Mention mentionAt(int row, QPoint point);
    void hideEmoteTooltip();
    void updateHoverPause();
    QSharedPointer<QTextDocument> document(int row);
    void jumpLatest();
    void jumpRow(int row);
    QString selectedText();
    QString messageText(int row);
    void copySelection();
    bool canReply(const Message &message) const;
    void stopAutoScroll();
    void advanceAutoScroll(QPoint pointer, qreal seconds);
    int search(const QString &text, int step = 0);
  signals:
    void userClicked(yc::Message message);
    void threadClicked(yc::Message message);
    void messageMenuRequested(yc::Message message, QPoint global);
    void replyRequested(yc::Message message);
    void mentionRequested(yc::Message message);
    void messageRightClicked(yc::Message message);
    void moderationRequested(yc::Message message, int action);
    void autoModRequested(yc::Message message, bool allow);
    void focused();

  protected:
    bool viewportEvent(QEvent *) override;
    void paintEvent(QPaintEvent *) override;
    void resizeEvent(QResizeEvent *) override;
    void mousePressEvent(QMouseEvent *) override;
    void mouseMoveEvent(QMouseEvent *) override;
    void mouseReleaseEvent(QMouseEvent *) override;
    void contextMenuEvent(QContextMenuEvent *) override;
    void keyPressEvent(QKeyEvent *) override;
    void wheelEvent(QWheelEvent *) override;
    void focusOutEvent(QFocusEvent *) override;
    void hideEvent(QHideEvent *) override;
};

class Composer : public QLineEdit {
    Q_OBJECT
  public:
    explicit Composer(Images *images, QWidget *parent = nullptr);

    struct CandidateVisual {
        QStringList urls;
        bool user = false;
    };

    QStringList candidates;
    QHash<QString, CandidateVisual> candidateVisuals;
    QStringList completions;
    QString completionHead, completionTail, completionValue, historyDraft;
    QStringList sentHistory;
    int historyIndex = -1;
    bool applyingHistory = false;
    int completionIndex = -1;
    QListWidget *suggestionPopup = nullptr;
    Images *images;
    QTimer suggestionTimer;
    bool applyingCompletion = false;
    bool navigatedSuggestions = false;
    QString completionPrefix() const;
    void scheduleSuggestions();
    void refreshSuggestions();
    void hideSuggestions();
    void renderSuggestions(int selected = -1);
    void applyCompletion(int index);
    void recordSent(const QString &text);
    QIcon suggestionIcon(const QString &value, const CandidateVisual &visual);
  signals:
    void completeRequested();
    void suggestionsShown();
    void escapePressed();

  protected:
    bool event(QEvent *) override;
    void keyPressEvent(QKeyEvent *) override;
    void focusOutEvent(QFocusEvent *) override;
    void hideEvent(QHideEvent *) override;
};

QString paneStreamTitle(const Source *source, const Config &cfg);
QImage roleBadge(const QString &role, int size);

class Pane : public QWidget {
    Q_OBJECT
  public:
    Pane(Hub *hub, QList<Source *> sources, QWidget *parent = nullptr, bool detached = false);
    ~Pane() override;
    Hub *hub;
    QList<QPointer<Source>> sources;
    QString uid;
    bool detached;
    QWidget *header, *replyBar, *searchBar, *decorations, *headerResize, *composer;
    QLabel *headerText, *headerIcon, *replyLabel, *countLabel, *searchCount;
    QLabel *chatModesLabel;
    QWidget *mixedHeader;
    QVector<QLabel *> mixedIcons, mixedTitles;
    QLabel *mixedMore;
    QTimer headerClock, historyReload;
    QToolButton *filterButton, *phoneButton, *moderationButton;
    QComboBox *target;
    Composer *input;
    QPushButton *sendButton, *emoteButton;
    ChatView *view = nullptr;
    QLineEdit *searchInput;
    Message reply;
    bool sending = false;
    int headerLines = 0, headerDragStartY = 0, headerDragStartLines = 0;
    bool headerDragging = false, headerDragMoved = false;
    QPointer<QWidget> headerDragWidget;
    quint64 sendEpoch = 0;
    QJsonObject filter;
    std::function<bool(const Message &)> extraFilter;
    std::function<bool(Source *, const QString &)> openBrowserPanel;
    std::function<void(Source *, const QString &, const QString &, const QString &, JsonCallback)> voteBrowserPoll;
    std::function<void(Source *, const QString &, const QString &, const QString &, int, JsonCallback)> predictInBrowser;
    QHash<QString, QString> pollSelection, pollQuestions, pollFeedback;
    QHash<QString, QJsonObject> hiddenPolls, hiddenPredictions;
    QSet<QString> pollRequests;
    QHash<QString, QString> predictionSelection, predictionQuestions, predictionFeedback;
    QHash<QString, int> predictionPoints;
    QSet<QString> predictionRequests;
    QHash<QString, QPointer<QLabel>> hypeLabels;
    QSet<QString> decorationImageUrls;
    bool decorationImageRefreshPending = false;
    QString threadId;
    void refresh();
    void refreshDecorations();
    void refreshHype(Source *source);
    void refreshChatModes();
    void refreshModeration();
    void runModeration(Message message, int action);
    void applyHeaderLineLimit();
    void reload();
    void incoming(Source *source, Message message);
    void send();
    void startReply(Message message);
    void mentionUser(Message message);
    void selectMessageSource(const Message &message);
    void cancelReply();
    void openEmotes();
    void showSearch();
    void setSources(QList<Source *> sources);
    Source *targetSource() const;
    QString key() const;
    QJsonObject serialize() const;
  signals:
    void focused(Pane *pane);
    void menuRequested(Pane *pane, QPoint point);
    void filtersRequested(Pane *pane);
    void phoneRequested(Pane *pane);
    void sourcesChanged();
    void headerLinesChanged();
    void userRequested(Pane *pane, Source *source, yc::Message message);
    void threadRequested(Source *source, yc::Message message);
    void messageMenu(Pane *pane, yc::Message message, QPoint point);

  protected:
    bool eventFilter(QObject *, QEvent *) override;
    void resizeEvent(QResizeEvent *) override;
};

class Workspace : public QWidget {
    Q_OBJECT
  public:
    Workspace(Hub *hub, QWidget *parent = nullptr);
    Hub *hub;
    QString uid, title;
    QPointer<Pane> focusedPane;
    QVBoxLayout *layout;
    QPointer<Pane> zoomed;
    QList<QPointer<QWidget>> zoomHidden;
    void toggleZoom(Pane *pane);
    void balanceSplits();
    QList<Pane *> panes() const;
    Pane *add(QList<Source *> sources, Pane *anchor = nullptr, Qt::Orientation orientation = Qt::Horizontal);
    void closePane(Pane *pane);
    QJsonObject serialize() const;
    QJsonObject serializeNode(QWidget *node) const;
    QWidget *restoreNode(const QJsonObject &node, int depth = 0);
    void restore(const QJsonObject &saved);
  signals:
    void paneAdded(Pane *pane);
    void changed();
};
} // namespace yc
